import express, { Request, Response} from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {HTTPServerHelper} from "../http-server-helper.js";
import {gracefulAppShutdownHandler} from "../app-shutdown.js";
import {Pooling} from "../pooling.js";
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import {type RequestContent} from "../types.js";
import {SequentialProcessor} from "../sequential-processor.js";
import {relayFetchRequest} from "../relay-fetch-request.js";
import type {AppConfig, WebServerConfig } from './app-config.js';

const configFilePath = process.env.CONFIG_FILE_PATH ?? "web-job-processor-config.json";
const appConfig = JSON.parse(fsSync.readFileSync(configFilePath, "utf8")) as AppConfig;

// fetch repay configuration
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_FETCH_RELAY_BASE_URL = "http://localhost:8080";
const DEFAULT_FETCH_RELAY_BEARER_TOKEN: string | null = null;
const DEFAULT_FETCH_REPAY_CONFIG = { baseUrl: DEFAULT_FETCH_RELAY_BASE_URL, bearerToken: DEFAULT_FETCH_RELAY_BEARER_TOKEN }; 
const fetchRelayConfig = appConfig.fetchRelayConfig || DEFAULT_FETCH_REPAY_CONFIG;
const fetchRelayBaseUrl = fetchRelayConfig.baseUrl ?? DEFAULT_FETCH_RELAY_BASE_URL;
const fetchRelayBearerToken = fetchRelayConfig.bearerToken ?? DEFAULT_FETCH_RELAY_BEARER_TOKEN;
///////////////////////////////////////////////////////////////////////////////////////////////////////

const webJobRootFolder: string = appConfig.webJobStorageConfig?.rootFolder || "";
if (!webJobRootFolder) {
    console.error(`[${new Date().toISOString()}] webJobRootFolder variable is not set`);
    process.exit(1);
}
const queueName: string = appConfig.queueName || "";
if (!queueName) {
    console.error(`[${new Date().toISOString()}] queueName variable is not set`);
    process.exit(1);
}

// web server configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_LISTEN_PORT: number = 8080;
const DEFAULT_LISTEN_HOST: string = "0.0.0.0";
const DEFAULT_WEB_SERVER_CONFIG: WebServerConfig = { listenPort: DEFAULT_LISTEN_PORT, listenHost: DEFAULT_LISTEN_HOST };
const webServerConfig = appConfig.webServerConfig ?? DEFAULT_WEB_SERVER_CONFIG;
const LISTEN_HOST = webServerConfig.listenHost ?? DEFAULT_LISTEN_HOST;
const PORT = webServerConfig.listenPort ?? DEFAULT_LISTEN_PORT;
///////////////////////////////////////////////////////////////////////////////////////////////////////

if (!fsSync.existsSync(webJobRootFolder)) {
    fsSync.mkdirSync(webJobRootFolder, { recursive: true });
}
const queueFolder = path.join(webJobRootFolder, queueName);
if (!fsSync.existsSync(queueFolder)) {
    fsSync.mkdirSync(queueFolder, { recursive: true });
}
const queueRequestsFolder = path.join(queueFolder, "requests");
if (!fsSync.existsSync(queueRequestsFolder)) {
    fsSync.mkdirSync(queueRequestsFolder, { recursive: true });
}
const queueResponsesFolder = path.join(queueFolder, "responses");
if (!fsSync.existsSync(queueResponsesFolder)) {
    fsSync.mkdirSync(queueResponsesFolder, { recursive: true });
}

console.log(`[${new Date().toISOString()}] webJobRootFolder=${webJobRootFolder}`);
console.log(`[${new Date().toISOString()}] queueFolder=${queueFolder}`);
console.log(`[${new Date().toISOString()}] fetchRelayBaseUrl=${fetchRelayBaseUrl}`);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(helmet());
app.use(morgan('combined'));

app.use((req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
});

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
    res.json({
        status: 'ok',
    });
});

type RequestId = string;
interface RequestEnvelope {
    reqId: RequestId;
    content: RequestContent<any>;
}

// DO NOT throw exception
async function processRequest(requestEnvelope: RequestEnvelope) {
    const {reqId, content: requestContent} = requestEnvelope;
    const outputFileName = `${reqId}.json`;
    try {
        const responseContent = await relayFetchRequest(fetchRelayBaseUrl, requestContent, fetchRelayBearerToken);
        const output = {request: requestContent, response: responseContent};
        const outputFilePath = path.join(queueResponsesFolder, outputFileName);
        await fs.writeFile(outputFilePath, JSON.stringify(output, null, 2));
    } catch (err) {
        console.error(`[${new Date().toISOString()}] Failed to process request: ${reqId}`, err);
    }
}

const webJobProcessor = new SequentialProcessor<RequestEnvelope[], void>(async (requestEnvelopes) => {
    const promises = requestEnvelopes.map(processRequest);
    await Promise.all(promises);
});
webJobProcessor.start();

interface ReadResult<T> {
    data: T | null;
    err: Error | null;
}

// DO NOT throw exception
async function readJSONFileContent<T>(filePath: string, deleteAfterRead: boolean) {
    try {
        const content = await fs.readFile(filePath, 'utf-8');
        const data: T = JSON.parse(content);
        return {data, err: null} as ReadResult<T>;
    } catch (err) {
        return {data: null, err: err as Error} as ReadResult<T>;
    } finally {
        if (deleteAfterRead) {
            const fileExists = await fs.stat(filePath).then(() => true).catch(() => false);
            if (fileExists) {
                await fs.unlink(filePath);
            }
        }
    }
}

interface RequestOrErr {
    reqId: RequestId;
    content: RequestContent<any> | null;
    err: Error | null;
}

const queuePooling = new Pooling<void>(async () => {
    // get a list of all json files in the queue folder
    const files = await fs.readdir(queueRequestsFolder);
    const jsonFiles = files.filter(file => path.extname(file) === '.json');
    const promises: Promise<RequestOrErr>[] = jsonFiles.map(async (file) => {
        const reqId = path.basename(file, '.json');
        const filePath = path.join(queueRequestsFolder, file);
        const result = await readJSONFileContent<RequestContent<any>>(filePath, true);
        const {data: content, err} = result;
        return {reqId, content, err} as RequestOrErr;
    });
    const result = await Promise.all(promises);
    result.filter(r => r.err).forEach(({reqId, err}) => {
        console.error(`[${new Date().toISOString()}] Failed to process request: ${reqId}`, err);
    });
    const requestEnvelopes = result.filter(r => r.content).map(({reqId, content}) => {
        const envelope: RequestEnvelope = {reqId, content: content!};
        return envelope;
    });
    webJobProcessor.submit(requestEnvelopes);
}, 50);
queuePooling.start();

const server = app.listen(PORT, LISTEN_HOST, (err?: Error) => {
    if (err) {
        console.error(`[${new Date().toISOString()}] Failed to start server:`, err);
        console.log(`[${new Date().toISOString()}] App exiting with code 1`);
        process.exit(1);
    }
    console.log(`[${new Date().toISOString()}] Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`[${new Date().toISOString()}] Health check: http://${LISTEN_HOST}:${PORT}/health`);
});
const httpServer = new HTTPServerHelper(server);

const shutdownTimeoutMS = 10_000;
const shutdownProc = async () => {
    await Promise.all([
        httpServer.close(),
        webJobProcessor.stop(),
        queuePooling.stop()
    ]);
};
gracefulAppShutdownHandler(
    shutdownProc,
    shutdownTimeoutMS
).on("signal-received", (signal) => {
    console.log(`[${new Date().toISOString()}] Signal received: ${signal}`);
}).on("shutdown-sequence-started", () => {
    console.log(`[${new Date().toISOString()}] Shutdown sequence started`);
}).on("successful-shutdown", () => {
    console.log(`[${new Date().toISOString()}] App successful shutdown`);
}).on("error-shutdown", (error) => {
    console.error(`[${new Date().toISOString()}] Error during shutdown:`, error);
}).on("shutdown-timeout", (shutdownTimeoutMS) => {
    console.error(`[${new Date().toISOString()}] Shutdown timed out after ${shutdownTimeoutMS}ms`);
}).on("app-exit", (code) => {
    console.log(`[${new Date().toISOString()}] App exiting with code ${code}`);
}).on("already-shutting-down", () => {
    console.log(`[${new Date().toISOString()}] Already shutting down`);
});
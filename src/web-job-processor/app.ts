import express, { Request, Response} from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {HTTPServerHelper} from "../http-server-helper.js";
import {gracefulAppShutdownHandler} from "../app-shutdown.js";
import {Pooling} from "../pooling.js";
import fs from 'node:fs/promises';
import path from 'node:path';
import {RequestContent, type RequestEnvelope, type RequestAckData as ResponseEnvelope, type RequestResponse} from "../sse-request/types.js";
import {SequentialProcessor} from "../sequential-processor.js";
import {is_json_content} from "../utils.js";

const PORT: number = (process.env.PORT ? parseInt(process.env.PORT) : 8080);
const LISTEN_HOST: string = process.env.LISTEN_HOST || '0.0.0.0';
const QUEUE_FOLDER: string = process.env.QUEUE_FOLDER || '';

if (!QUEUE_FOLDER) {
    console.error(`[${new Date().toISOString()}] QUEUE_FOLDER environment variable is not set`);
    process.exit(1);
}

const queueRequestsFolder = path.join(QUEUE_FOLDER, "/requests");
const queueResponsesFolder = path.join(QUEUE_FOLDER, "/responses");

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

const BASE_URL = "http://localhost:8080";

async function fetchRequest(requestContent: RequestContent) {
    const {path, method, body, headers} = requestContent;
    const url = `${BASE_URL}${path}`;
    const response = await fetch(url, {method, body, headers});
    const responseBody = await response.text();
    let status = response.status;
    let responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
    });
    let resBody: any = (responseBody ? responseBody : null);
    const resContentType = responseHeaders['content-type'];
    if (resContentType && is_json_content(resContentType) && resBody) {
        try {
            resBody = JSON.parse(responseBody);
        } catch (err) {
            console.error(`[${new Date().toISOString()}] Failed to parse JSON response:`, err);
            status = 500;
            resBody = {message: "Failed to parse JSON response"};
            responseHeaders = {"content-type": "application/json"};
        }
    }
    return {status, body: resBody, headers: {...responseHeaders}} as RequestResponse;
}

async function makeRequest(requestEnvelope: RequestEnvelope) {
    const {reqId, content: requestContent} = requestEnvelope;
    const responseContent = await fetchRequest(requestContent);
    return {reqId, response: responseContent} as ResponseEnvelope;
}

async function processRequest(requestEnvelope: RequestEnvelope) {
    const {reqId} = requestEnvelope;
    const outputFileName = `${reqId}.json`;
    try {
        const responseEnvelope = await makeRequest(requestEnvelope);
        const output = {request: requestEnvelope, response: responseEnvelope};
        const outputFilePath = path.join(queueResponsesFolder, outputFileName);
        await fs.writeFile(outputFilePath, JSON.stringify(output, null, 2));
    } catch (err) {
        console.error(`[${new Date().toISOString()}] Failed to process request: ${reqId}`, err);
    }
}

const webJobProcessor = new SequentialProcessor<RequestEnvelope[], void>(async (requestEnvelopes) => {
    const reqPromises = requestEnvelopes.map(processRequest);
    await Promise.all(reqPromises);
});
webJobProcessor.start();

interface ReadResult<T> {
    data: T | null;
    err: Error | null;
    filePath: string;
}

// DO NOT throw exception
async function readJSONFileContent<T>(filePath: string, deleteAfterRead: boolean) {
    try {
        const content = await fs.readFile(filePath, 'utf-8');
        const data: T = JSON.parse(content);
        return {data, err: null, filePath} as ReadResult<T>;
    } catch (err) {
        return {data: null, err: err as Error, filePath} as ReadResult<T>;
    } finally {
        if (deleteAfterRead) {
            await fs.unlink(filePath);
        }
    }
}

const queuePooling = new Pooling<void>(async () => {
    // get a list of all json files in the queue folder
    const files = await fs.readdir(queueRequestsFolder);
    const jsonFiles = files.filter(file => path.extname(file) === '.json');
    const promises: Promise<ReadResult<RequestEnvelope>>[] = jsonFiles.map(async (file) => {
        const fileBaseName = path.basename(file, '.json');
        const filePath = path.join(queueRequestsFolder, file);
        const result = await readJSONFileContent<RequestEnvelope>(filePath, true);
        try {
            const {data: requestEnvelope} = result;
            const reqId = requestEnvelope?.reqId;
            if (!reqId) {
                throw new Error(`Invalid request envelope: missing reqId in file ${filePath}`);
            }
            if (reqId !== fileBaseName) {
                throw new Error(`Invalid request envelope: reqId (${reqId}) does not match file base name (${fileBaseName}) in file ${filePath}`);
            }
            return result;
        } catch (err) {
            return {data: null, err: err as Error, filePath} as ReadResult<RequestEnvelope>;
        }
    });
    const result = await Promise.all(promises);
    result.filter(r => r.err).forEach(({filePath, err}) => {
        console.error(`[${new Date().toISOString()}] Failed to process JSON file: ${filePath}`, err);
    });
    const requestEnvelopes = result.filter(r => r.data).map(({data}) => data!);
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
import express, { NextFunction, Request, Response } from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import fs from 'node:fs';
import type { WebServerConfig, AppConfig, UserTokenForwardMethod, UserTokenForwardConfig } from './app-config.js';
import { authorizationToUserLookupFactory } from '../auth-to-user-lookup-factory.js';
import { RequestGetSet } from './request-get-set.js';
import { getUserAuthorizationMiddleware } from '../../batch/auth-middleware.js';
import { router as debugRouter } from './debug/index.js';
import { router as servicesRouter } from './services/index.js';
import { getPoolsLoader } from './pools-loader.js';
import { gracefulAppShutdownHandler } from "../../app-shutdown.js";
import { HTTPServerHelper } from '../../http-server-helper.js';

const configFilePath = process.env.CONFIG_FILE_PATH ?? "batch-controller-config.json";
const appConfig = JSON.parse(fs.readFileSync(configFilePath, "utf8")) as AppConfig;

const poolDefsFilePath = process.env.POOL_DEFS_FILE_PATH ?? "batch-pool-defs.json";
if (!fs.existsSync(poolDefsFilePath)) {
    throw new Error(`Pool definitions file not found: ${poolDefsFilePath}`);
}
console.log(`poolDefsFilePath=${poolDefsFilePath}`);

const poolsLoader = getPoolsLoader();
poolsLoader.on("loaded", (poolDefs) => {
    console.log(`# of Pools loaded:`, poolDefs.length);
}).on("loading", () => {
    console.log(`Loading pools...`);
}).load(poolDefsFilePath);

// web server configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_LISTEN_PORT: number = 4040;
const DEFAULT_LISTEN_HOST: string = "0.0.0.0";
const DEFAULT_WEB_SERVER_CONFIG: WebServerConfig = { listenPort: DEFAULT_LISTEN_PORT, listenHost: DEFAULT_LISTEN_HOST };
const webServerConfig = appConfig.webServerConfig ?? DEFAULT_WEB_SERVER_CONFIG;
const LISTEN_HOST = webServerConfig.listenHost ?? DEFAULT_LISTEN_HOST;
const PORT = webServerConfig.listenPort ?? DEFAULT_LISTEN_PORT;
///////////////////////////////////////////////////////////////////////////////////////////////////////

// authorization to user lookup configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const AUTH_TO_USER_LOOKUP_URN = appConfig.authConfig?.userLookupUrn ?? '';
if (!AUTH_TO_USER_LOOKUP_URN) {
    throw new Error("AUTH_TO_USER_LOOKUP_URN is empty");
}
console.log(`Using AUTH_TO_USER_LOOKUP_URN: ${AUTH_TO_USER_LOOKUP_URN}`);
///////////////////////////////////////////////////////////////////////////////////////////////////////

// internal systems bearer token configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const internalSystemsBearerToken = appConfig.internalSystemsBearerToken ?? null;
///////////////////////////////////////////////////////////////////////////////////////////////////////

// user token forward configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_USER_TOKEN_FORWARD_METHOD: UserTokenForwardMethod = "user-json-encoded-in-bearer-token";
const userTokenForwardConfig = appConfig.userTokenForwardConfig ?? { forwardMethod: DEFAULT_USER_TOKEN_FORWARD_METHOD };
const userTokenForwardMethod = userTokenForwardConfig.forwardMethod ?? DEFAULT_USER_TOKEN_FORWARD_METHOD;
console.log(`userTokenForwardMethod=${userTokenForwardMethod}`);
///////////////////////////////////////////////////////////////////////////////////////////////////////

// job configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_MOST_RECENT_JOBS_LIMIT: number = 300;
const DEFAULT_MAX_TASKS_PER_PAGE: number = 100;
const jobConfig = appConfig.jobConfig ?? { mostRecentJobsLimit: DEFAULT_MOST_RECENT_JOBS_LIMIT, maxTasksPerPage: DEFAULT_MAX_TASKS_PER_PAGE };
const mostRecentJobsLimit = jobConfig.mostRecentJobsLimit ?? DEFAULT_MOST_RECENT_JOBS_LIMIT;
const maxTasksPerPage = jobConfig.maxTasksPerPage ?? DEFAULT_MAX_TASKS_PER_PAGE;
if (mostRecentJobsLimit <= 0) {
    throw new Error(`mostRecentJobsLimit (${mostRecentJobsLimit}) must be greater than 0`);
}
if (maxTasksPerPage <= 0) {
    throw new Error(`maxTasksPerPage (${maxTasksPerPage}) must be greater than 0`);
}
console.log(`mostRecentJobsLimit=${mostRecentJobsLimit}`);
console.log(`maxTasksPerPage=${maxTasksPerPage}`);
///////////////////////////////////////////////////////////////////////////////////////////////////////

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

// regular user authorization middleware setup
const authToUserLookup = authorizationToUserLookupFactory(AUTH_TO_USER_LOOKUP_URN);
const userAuthorizationMiddleware = getUserAuthorizationMiddleware(RequestGetSet, authToUserLookup);

app.use(userAuthorizationMiddleware, (req: Request, res: Response, next: NextFunction) => {
    const req_gs = new RequestGetSet(req);
    req_gs.internalSystemsAuthorization = (internalSystemsBearerToken ? `Bearer ${internalSystemsBearerToken}` : null);
    req_gs.poolDefsFilePath = poolDefsFilePath;
    req_gs.userTokenForwardMethod = userTokenForwardMethod;
    req_gs.defaultMostRecentJobsLimit = mostRecentJobsLimit;
    req_gs.maxTasksPerPage = maxTasksPerPage;
    req_gs.fetchSelf = (path: string, init?: RequestInit) => {
        if (req.headers.authorization) {
            if (!init) init = {};
            if (!init.headers) init.headers = {};
            (init.headers as Record<string, string>)['Authorization'] = req.headers.authorization;
        }
        return fetchSelf(path, init);
    };
    next();
});

// route /debug
app.use('/debug', debugRouter);

// route /services
app.use('/services', servicesRouter);

// Start server
const server = app.listen(PORT, LISTEN_HOST, async (err?: Error) => {
    if (err) {
        console.error(`[${new Date().toISOString()}] Failed to start server:`, err);
        await poolsLoader.close();
        console.log(`[${new Date().toISOString()}] App exiting with code 1`);
        process.exit(1);
    }
    console.log(`[${new Date().toISOString()}] Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`[${new Date().toISOString()}] Health check: http://${LISTEN_HOST}:${PORT}/health`);
});

const httpServer = new HTTPServerHelper(server);
httpServer.disableAllBuiltinTimeouts();

/**
 * Send an HTTP request to this express app itself.
 * @param path request path, e.g. "/health" or "/job/23"
 * @param init standard fetch options (method, headers, body, signal, ...)
 */
async function fetchSelf(path: string, init?: RequestInit): Promise<globalThis.Response> {
    if (!server.listening) {
        await new Promise<void>((resolve, reject) => {
            server.once('listening', resolve);
            server.once('error', reject);
        });
    }
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
        throw new Error(`Unsupported server address: ${addr}`);
    }
    // a wildcard bind address (0.0.0.0 / ::) isn't a valid target; use loopback instead
    const host = (addr.address === '0.0.0.0' || addr.address === '::')
        ? '127.0.0.1'
        : (addr.family === 'IPv6' ? `[${addr.address}]` : addr.address);
    const url = new URL(path, `http://${host}:${addr.port}`);
    return fetch(url, init);
}

const shutdownTimeoutMS = 10_000;
const shutdownProc = async () => {
    await Promise.all([
        httpServer.close(),
        poolsLoader.close()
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
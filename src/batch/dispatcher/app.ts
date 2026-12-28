import express, { NextFunction, Request, Response } from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {ConnectionManager as RequestConnectionManager} from '../../sse-request/connection-manager.js';
import {Dispatcher} from "./dispatcher.js";
import type {
    AppConfig,
    WebServerConfig,
    JobKillConfig,
    DispatchMonitorConfig,
    RequestConnectionConfig,
    NodesSystemLoadConfig
} from "./app-config.js";
import fs from 'node:fs';
import { RequestGetSet } from "./request-get-set.js";
import { router as dispatcherRouter } from './dispatcher/index.js';
import { router as internalRouter } from './internal/index.js';
import { LocalDispatcherAbstraction } from './local-dispatcher-abstraction.js';
import { DispatchMonitor } from './dispatch-monitor.js';
import { authorizationToUserLookupFactory } from '../auth-to-user-lookup-factory.js';
import { getUserAuthorizationMiddleware, getStaticBearerTokenAuthorizationMiddleWare } from '../auth-middleware.js';
import { HTTPServerHelper } from '../../http-server-helper.js';
import { gracefulAppShutdownHandler } from "../../app-shutdown.js";

// Load application configuration from JSON file (default ./batch-dispatcher-config.json, override with env var. CONFIG_FILE_PATH)
const configFilePath = process.env.CONFIG_FILE_PATH ?? "batch-dispatcher-config.json";
const appConfig = JSON.parse(fs.readFileSync(configFilePath, "utf8")) as AppConfig;

// web server configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_LISTEN_PORT: number = 8080;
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
//////////////////////////////////////////////////////////////////////////////////////////////////////

// request-based SSE connection configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_PING_INTERVAL_MS: number = 30000;
const DEFAULT_REQUEST_TIMEOUT_MS: number = 30000;
const requestConnectionConfig: RequestConnectionConfig = appConfig.requestConnectionConfig ?? {
    pingIntervalMS: DEFAULT_PING_INTERVAL_MS,
    requestTimeoutMS: DEFAULT_REQUEST_TIMEOUT_MS
};
const reqConnPingIntervalMS = requestConnectionConfig.pingIntervalMS ?? DEFAULT_PING_INTERVAL_MS;
const reqConnRequestTimeoutMS = requestConnectionConfig.requestTimeoutMS ?? DEFAULT_REQUEST_TIMEOUT_MS;
///////////////////////////////////////////////////////////////////////////////////////////////////////

// job kill configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_JOB_KILL_RETRIES: number = 2;
const DEFAULT_JOB_KILL_TRY_INTERVAL_MS: number = 2000;
const jobKillConfig: JobKillConfig = appConfig.jobKillConfig ?? {
    retries: DEFAULT_JOB_KILL_RETRIES,
    tryIntervalMS: DEFAULT_JOB_KILL_TRY_INTERVAL_MS
};
const jobKillRetries = jobKillConfig.retries ?? DEFAULT_JOB_KILL_RETRIES;
const jobKillTryIntervalMS = jobKillConfig.tryIntervalMS ?? DEFAULT_JOB_KILL_TRY_INTERVAL_MS;
///////////////////////////////////////////////////////////////////////////////////////////////////////

// Dispatch monitor configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_DISPATCH_MONITOR_THROTTLE_INTERVAL_MS: number = 1000; // 1 second
const dispatchMonitorConfig: DispatchMonitorConfig = appConfig.dispatchMonitorConfig ?? {
    throttleIntervalMS: DEFAULT_DISPATCH_MONITOR_THROTTLE_INTERVAL_MS
};
const dispatchMonitorThrottleIntervalMS = dispatchMonitorConfig.throttleIntervalMS ?? DEFAULT_DISPATCH_MONITOR_THROTTLE_INTERVAL_MS;   
///////////////////////////////////////////////////////////////////////////////////////////////////////

// Nodes system load configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_NODES_SYSTEM_LOAD_POOLING_INTERVAL_MS: number = 30000;
const nodesSystemLoadConfig: NodesSystemLoadConfig = appConfig.nodesSystemLoadConfig ?? {
    poolingIntervalMS: DEFAULT_NODES_SYSTEM_LOAD_POOLING_INTERVAL_MS
};
const nodesSystemLoadPoolingIntervalMS = nodesSystemLoadConfig.poolingIntervalMS ?? DEFAULT_NODES_SYSTEM_LOAD_POOLING_INTERVAL_MS;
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

// SSE connector for all task launcher nodes
const nodesConnectionManager = new RequestConnectionManager(reqConnPingIntervalMS, reqConnRequestTimeoutMS);

// instantiate a local task dispatcher
const dispatcher = new Dispatcher(
    nodesConnectionManager,
    jobKillRetries,
    jobKillTryIntervalMS,
    nodesSystemLoadPoolingIntervalMS
);
dispatcher.on("dispatching", (sessionId) => {
    console.log(`Dispatcher <<dispatching>>: sessionId=${sessionId}`);
}).on("dispatch-completed", (dispatchSession) => {
    console.log(`Dispatcher <<dispatch-completed>>:`, JSON.stringify(dispatchSession.toJSON()));
}).on("one-task-dispatched", (row, sessionId) => {
    console.log(`Dispatcher <<one-task-dispatched>>: sessionId=${sessionId}`, JSON.stringify(row));
}).on("enabled", () => {
    console.log(`Dispatcher <<enabled>>`);
}).on("disabled", () => {
    console.log(`Dispatcher <<disabled>>`);
}).on("started", () => {
    console.log(`Dispatcher <<started>>`);
}).on("stopping", () => {
    console.log(`Dispatcher <<stopping>>`);
}).on("stopped", () => {
    console.log(`Dispatcher <<stopped>>`);
}).on("node-added", (node) => {
    console.log(`<<node-added>>: ${node.hostname} (ID: ${node.id}, Session ID: ${node.sessionId}, Allocated Task Slots: ${node.allocatedTaskSlots})`);
    console.log(`Current nodes: ${dispatcher.numNodes}, Usable Task Slots: ${dispatcher.numUsableTaskSlots}`);
}).on("node-removed", (node) => {
    console.log(`<<node-removed>>: ${node.hostname} (ID: ${node.id}, Session ID: ${node.sessionId})`);
    console.log(`Current nodes: ${dispatcher.numNodes}, Usable Task Slots: ${dispatcher.numUsableTaskSlots}`);
}).on("task-finished-on-node", (node, payload) => {
    console.log(`Node ${node.hostname} (ID: ${node.id}) <<task-finished-on-node>>:`, JSON.stringify(payload));
}).on("killing-job", (jobId) => {
    console.log(`<<killing-job>>: jobId=${jobId}`);
}).on("job-killed", (jobId) => {
    console.log(`<<job-killed>>: jobId=${jobId}`);
}).on("job-kill-retry", (jobId, retryIndex, numProcessKilled) => {
    console.log(`<<job-kill-retry>>: jobId=${jobId}, retryIndex=${retryIndex}, numProcessKilled=${numProcessKilled}`);
}).on("job-kill-error", (jobId, error) => {
    console.log(`<<job-kill-error>>: jobId=${jobId}, error=${error}`);
}).start();

// initialize dispatcher abstraction for all requests
app.use((req: Request, res: Response, next: NextFunction) => {
    const req_gs = new RequestGetSet(req);
    req_gs.dispatcher = new LocalDispatcherAbstraction(dispatcher);
    next();
});

// route /task-launcher
const taskLauncherRouter = express.Router();
app.use('/task-launcher', taskLauncherRouter);
// SSE endpoint for task launcher: /task-launcher/events
nodesConnectionManager.setupExpressRouter(taskLauncherRouter, "/events");

// internal systems authorization middleware
const internalSysAuthorizationMiddleware = getStaticBearerTokenAuthorizationMiddleWare(internalSystemsBearerToken);

// route /internal (for internal systems)
app.use('/internal', internalSysAuthorizationMiddleware, internalRouter);

// regular user authorization middleware
const authToUserLookup = authorizationToUserLookupFactory(AUTH_TO_USER_LOOKUP_URN);
const userAuthorizationMiddleware = getUserAuthorizationMiddleware(RequestGetSet, authToUserLookup);

app.use(userAuthorizationMiddleware);

app.get("/me", (req: Request, res: Response) => {
    const {user} = new RequestGetSet(req);
    res.json(user);
});

// connector for dispatcher events
const dispatcherEventsConnector = new RequestConnectionManager(reqConnPingIntervalMS, reqConnRequestTimeoutMS);

dispatcherEventsConnector.on("connected", (conn) => {
    console.log(`Dispatcher events listener (connId=${conn.connId}, remoteSocketAddress=${conn.remoteSocketAddress}) <<connected>>`);
}).on("disconnected", (conn) => {
    console.log(`Dispatcher events listener (connId=${conn.connId}, remoteSocketAddress=${conn.remoteSocketAddress}) <<disconnected>>`);
}).on("connection-rejected", (remoteAddress, remotePort) => {
    console.log(`Dispatcher events listener (remoteSocketAddress=${remoteAddress}, remotePort=${remotePort}) try to connect but got rejected <<connection-rejected>>`);
});

// dispatch monitor (throttled) monitoring the dispatcher
const dispatchMonitor = new DispatchMonitor(dispatcher, dispatchMonitorThrottleIntervalMS);
dispatchMonitor.on("queue-change", (data) => {
    dispatcherEventsConnector.broadcastNotification("queue-change", data);
}).on("nodes-change", (data) => {
    dispatcherEventsConnector.broadcastNotification("nodes-change", data);
}).on("job-killer-change", (data) => {
    dispatcherEventsConnector.broadcastNotification("job-killer-change", data);
}).on("dispatcher-change", (data) => {
    dispatcherEventsConnector.broadcastNotification("dispatcher-change", data);
}).on("started", () => {
    console.log("DispatchMonitor <<started>>");
}).on("stopping", () => {
    console.log("DispatchMonitor <<stopping>>");
}).on("stopped", () => {
    console.log("DispatchMonitor <<stopped>>");
}).start();

// route /dispatcher
app.use('/dispatcher', dispatcherRouter);
// SSE endpoint for dispatcher monitor: /dispatcher/events
dispatcherEventsConnector.setupExpressRouter(dispatcherRouter, "/events");

// Start server
const server = app.listen(PORT, LISTEN_HOST, async (err?: Error) => {
    if (err) {
        console.error(`[${new Date().toISOString()}] Failed to start server:`, err);
        await Promise.all([
            dispatcher.stop(),
            dispatchMonitor.stop()
        ]);
        console.log(`[${new Date().toISOString()}] App exiting with code 1`);
        process.exit(1);
    }
    console.log(`[${new Date().toISOString()}] Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`[${new Date().toISOString()}] Task launcher SSE endpoint: http://${LISTEN_HOST}:${PORT}/task-launcher/events`);
    console.log(`[${new Date().toISOString()}] Dispatcher monitor SSE endpoint: http://${LISTEN_HOST}:${PORT}/dispatcher/events`);
    console.log(`[${new Date().toISOString()}] Health check: http://${LISTEN_HOST}:${PORT}/health`);
});

const httpServer = new HTTPServerHelper(server);
httpServer.disableAllBuiltinTimeouts();

const shutdownTimeoutMS = 10_000;
const shutdownProc = async () => {
    await Promise.all([
        httpServer.close(),
        dispatcher.stop(),
        dispatchMonitor.stop()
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
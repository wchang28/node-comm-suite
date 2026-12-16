import express, { NextFunction, Request, Response } from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {ConnectionManager as RequestConnectionManager} from '../../sse-request/connection-manager.js';
import {Dispatcher} from "./dispatcher.js";
import type {
    AppConfig,
    WebServerConfig,
    JobKillConfig,
    MostRecentJobsConfig,
    DispatchMonitorConfig,
    RequestConnectionConfig,
    NodesSystemLoadConfig
} from "./app-config.js";
import fs from 'node:fs';
import { createPoolDataPlaneDBPool } from "./db-pools.js";
import { RequestGetSet } from "./request-get-set.js";
import { router as dispatcherRouter } from './dispatcher/index.js';
import { router as jobRouter } from './job/index.js';
import { LocalDispatcherAbstraction } from './local-dispatcher-abstraction.js';
import { DispatchMonitor } from './dispatch-monitor.js';
import { MostRecentJobsMonitor } from './most-recent-jobs-monitor.js';
import { ClientConnectionsMonitor } from './client-connections-monitor.js';
import { authorizationToUserLookupFactory } from './auth-to-user-lookup-factory.js';

// DB settings come from a JSON file (default ./task-launcher-config.json, override with env var. CONFIG_FILE_PATH)
const configFilePath = process.env.CONFIG_FILE_PATH ?? "dispatcher-config.json";
const appConfig = JSON.parse(fs.readFileSync(configFilePath, "utf8")) as AppConfig;
const dbConfig = appConfig.dbConfig;
if (!dbConfig) {
    throw new Error("DB config is missing in the app config file.");
}
console.log(`Using DB type: ${dbConfig.type}, schema: ${dbConfig.schema}`);
const poolDataPlaneDBPool = createPoolDataPlaneDBPool(dbConfig.type, dbConfig.poolConfig, dbConfig.schema);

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

// most recent jobs configuration defaults and initialization
///////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_MOST_RECENT_JOBS_LIMIT: number = 300;
const DEFAULT_MOST_RECENT_JOBS_POOLING_INTERVAL_MS: number = 500; // 0.5 seconds
const mostRecentJobsConfig: MostRecentJobsConfig = appConfig.mostRecentJobsConfig ?? {
    limit: DEFAULT_MOST_RECENT_JOBS_LIMIT,
    poolingIntervalMS: DEFAULT_MOST_RECENT_JOBS_POOLING_INTERVAL_MS
};
const mostRecentJobsLimit = mostRecentJobsConfig.limit ?? DEFAULT_MOST_RECENT_JOBS_LIMIT;
const mostRecentJobsPoolingIntervalMS = mostRecentJobsConfig.poolingIntervalMS ?? DEFAULT_MOST_RECENT_JOBS_POOLING_INTERVAL_MS;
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

// route /task-launcher
const taskLauncherRouter = express.Router();
app.use('/task-launcher', taskLauncherRouter);
// SSE endpoint for task launcher: /task-launcher/events
nodesConnectionManager.setupExpressRouter(taskLauncherRouter, "/events");

// connector for dispatcher events
const dispatcherEventsConnector = new RequestConnectionManager(reqConnPingIntervalMS, reqConnRequestTimeoutMS);
// connector for most recent jobs events
const recentJobsEventsConnector = new RequestConnectionManager(reqConnPingIntervalMS, reqConnRequestTimeoutMS);
// connector for client connections events
const connectionsEventsConnector = new RequestConnectionManager(reqConnPingIntervalMS, reqConnRequestTimeoutMS);

// client connections monitor monitoring all SSE client connections to this server
const clientConnectionsMonitor = new ClientConnectionsMonitor(
    dispatcherEventsConnector,
    recentJobsEventsConnector,
    connectionsEventsConnector
);

clientConnectionsMonitor.on("change", () => {
    connectionsEventsConnector.broadcastNotification("change", clientConnectionsMonitor.toJSON());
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

// most recent jobs monitor monitoring the most recent submitted jobs
const mostRecentJobsMonitor = new MostRecentJobsMonitor(poolDataPlaneDBPool, mostRecentJobsLimit, mostRecentJobsPoolingIntervalMS);
mostRecentJobsMonitor
.on("change", () => {
    recentJobsEventsConnector.broadcastNotification("change", mostRecentJobsMonitor.toJSON());
}).on("started", () => {
    console.log("MostRecentJobsMonitor <<started>>");
}).on("stopping", () => {
    console.log("MostRecentJobsMonitor <<stopping>>");
}).on("stopped", () => {
    console.log("MostRecentJobsMonitor <<stopped>>");
}).start();

const authToUserLookup = authorizationToUserLookupFactory(AUTH_TO_USER_LOOKUP_URN);

const authorizationMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || "";
    try {
        if (!authHeader) {
            throw new Error("Missing Authorization header");
        }
        const user = await authToUserLookup.lookupForUser(authHeader);
        if (!user) {
            throw new Error("Unauthorized");
        }
        const req_gs = new RequestGetSet(req);
        req_gs.user = user;
        next();
    } catch(err) {
        res.status(401).json({ message: 'Unauthorized' });
    }
};

app.use(authorizationMiddleware, (req: Request, res: Response, next: NextFunction) => {
    const req_gs = new RequestGetSet(req);
    req_gs.poolDataPlaneDBPool = poolDataPlaneDBPool;
    req_gs.dispatcher = new LocalDispatcherAbstraction(dispatcher);
    req_gs.defaultMostRecentJobsLimit = mostRecentJobsLimit;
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

app.get("/me", (req: Request, res: Response) => {
    const {user} = new RequestGetSet(req);
    res.json(user);
});

app.get("/time-iso", (req: Request, res: Response) => {
    res.json({ time: new Date().toISOString() });
});

app.get("/time-epoch", (req: Request, res: Response) => {
    res.json({ time: new Date().getTime() });
});

// route /dispatcher
app.use('/dispatcher', dispatcherRouter);
// SSE endpoint for dispatcher monitor: /dispatcher/events
dispatcherEventsConnector.setupExpressRouter(dispatcherRouter, "/events");

// route /recent-jobs
const recentJobsRouter = express.Router();
app.use('/recent-jobs', recentJobsRouter);
recentJobsRouter.get("/", (req: Request, res: Response) => {
    res.json(mostRecentJobsMonitor.toJSON());
});
// SSE endpoint for recent jobs monitor: /recent-jobs/events
recentJobsEventsConnector.setupExpressRouter(recentJobsRouter, "/events");

// route /client-connections
const clientConnectionsRouter = express.Router();
app.use('/client-connections', clientConnectionsRouter);
clientConnectionsRouter.get("/", (req: Request, res: Response) => {
    res.json(clientConnectionsMonitor.toJSON());
});
// SSE endpoint for connections monitor: /client-connections/events
connectionsEventsConnector.setupExpressRouter(clientConnectionsRouter, "/events");

// route /job
app.use('/job', jobRouter);

// Start server
const server = app.listen(PORT, LISTEN_HOST, () => {
    console.log(`Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`Task launcher SSE endpoint: http://${LISTEN_HOST}:${PORT}/task-launcher/events`);
    console.log(`Dispatcher monitor SSE endpoint: http://${LISTEN_HOST}:${PORT}/dispatcher/events`);
    console.log(`Recent jobs monitor SSE endpoint: http://${LISTEN_HOST}:${PORT}/recent-jobs/events`);
    console.log(`Client connections monitor SSE endpoint: http://${LISTEN_HOST}:${PORT}/client-connections/events`);
    console.log(`Health check: http://${LISTEN_HOST}:${PORT}/health`);
});

// Disable all built-in Node.js HTTP timeouts
server.timeout = 0;
server.requestTimeout = 0;
server.headersTimeout = 0;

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

/*
// example usage
fetchSelf('/health')
    .then((res) => res.json())
    .then((body) => console.log(`fetchSelf /health:`, JSON.stringify(body)))
    .catch((err) => console.error(`fetchSelf /health failed:`, err));
*/

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sig, () => {
        console.log(`${sig} received, shutting down...`);
        const serverClosedPromise = new Promise<void>((resolve) => {
            server.closeAllConnections();
            server.close(() => {
                console.log(`app server <<closed>>`);
                resolve();
            });
        });
        const promise = Promise.all([
            serverClosedPromise,
            dispatcher.stop(),
            dispatchMonitor.stop(),
            mostRecentJobsMonitor.stop()
        ]);
        promise.then(() => {
            console.log(`Shutdown complete.`);
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 10_000).unref();
    });
}
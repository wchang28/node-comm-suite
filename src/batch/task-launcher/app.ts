import { TaskLauncherApp } from "./task-launcher-app.js";
import { createDBPool } from "./db-pools.js";
import type { AppConfig, DispatcherConfig, TaskSlotsConfig, WebServerConfig } from "./app-config.js";
import { RequestBasedSystemLoadingLogger } from "../request-based-system-loading-logger.js";
import fs from 'node:fs';
import { ISystemLoadingLogger } from "../types.js";
import { gracefulAppShutdownHandler } from "../../app-shutdown.js";

// DB settings come from a JSON file (default ./task-launcher-config.json, override with env var. CONFIG_FILE_PATH)
const configFilePath = process.env.CONFIG_FILE_PATH ?? "batch-task-launcher-config.json";
const appConfig = JSON.parse(fs.readFileSync(configFilePath, "utf8")) as AppConfig;

const dbConfig = appConfig.dbConfig;
if (!dbConfig) {
    throw new Error("DB config is missing in the app config file.");
}
console.log(`Using DB type: ${dbConfig.type}, schema: ${dbConfig.schema}`);
const dbPool = createDBPool(dbConfig.type, dbConfig.poolConfig, dbConfig.schema);

const DEFAULT_DISPATCHER_SSE_URL = "http://localhost:8080/task-launcher/events";
const DEFAULT_DISPATCHER_CONFIG: DispatcherConfig = { sseUrl: DEFAULT_DISPATCHER_SSE_URL };
const dispatcherConfig = appConfig.dispatcherConfig ?? DEFAULT_DISPATCHER_CONFIG;
const dispatcherSSEUrl = dispatcherConfig.sseUrl ?? DEFAULT_DISPATCHER_SSE_URL;
console.log(`dispatcher SSE URL=${dispatcherSSEUrl}`);

const DEFAULT_TASK_SLOTS_CONFIG: TaskSlotsConfig = { reservedCPUs: 2, allocatedTaskSlots: null };
const taskSlotsConfig = appConfig.taskSlotConfig ?? DEFAULT_TASK_SLOTS_CONFIG;

const DEFAULT_LISTEN_PORT: number = 3000;
const DEFAULT_LISTEN_HOST: string = "0.0.0.0";
const DEFAULT_WEB_SERVER_CONFIG: WebServerConfig = { listenPort: DEFAULT_LISTEN_PORT, listenHost: DEFAULT_LISTEN_HOST };
const webServerConfig = appConfig.webServerConfig ?? DEFAULT_WEB_SERVER_CONFIG;

const DEFAULT_HOST_CONFIG = { mainDiskDrivePath: "/mnt/c" };
const hostConfig = appConfig.hostConfig ?? DEFAULT_HOST_CONFIG;

const systemLoadingMonitorConfig = appConfig.systemLoadingMonitorConfig ?? null;
const systemLoadPoolingIntervalMS = (systemLoadingMonitorConfig ? systemLoadingMonitorConfig.poolingIntervalMS ?? 3000 : 3000);

const systemLoadingLogger: ISystemLoadingLogger | null = (systemLoadingMonitorConfig != null && systemLoadingMonitorConfig.url
    ? new RequestBasedSystemLoadingLogger(systemLoadingMonitorConfig.url, systemLoadingMonitorConfig.bearerToken ?? null)
    : null
);

const LISTEN_HOST = webServerConfig.listenHost ?? DEFAULT_LISTEN_HOST;
const PORT = webServerConfig.listenPort ?? DEFAULT_LISTEN_PORT;

const app = new TaskLauncherApp(
    dispatcherSSEUrl,
    null,
    dbPool,
    systemLoadingLogger,
    LISTEN_HOST,
    PORT,
    systemLoadPoolingIntervalMS,
    taskSlotsConfig.reservedCPUs,
    taskSlotsConfig.allocatedTaskSlots,
    hostConfig.mainDiskDrivePath
);
console.log(`sessionId=${app.sessionId}`);
console.log(`allocatedTaskSlots=${app.allocatedTaskSlots}`);
app.on("starting", () => {
    console.log(`[${new Date().toISOString()}] starting the task launcher app...`);
}).on("started", (listenAddr) => {
    console.log(`[${new Date().toISOString()}] task launcher app has started`);
    console.log(`[${new Date().toISOString()}] task launcher app is listening on ${listenAddr}`);
    console.log(`[${new Date().toISOString()}] task launcher app health url: ${listenAddr}/health`);
}).on("start-error", (error) => {
    console.error(`[${new Date().toISOString()}] <<start-error>> ${error}`);
    console.log(`[${new Date().toISOString()}] App exiting with code 1`);
    process.exit(1);
}).on("stop-error", (error) => {
    console.error(`[${new Date().toISOString()}] <<stop-error>> ${error}`);
}).on("stopping", () => {
    console.log(`[${new Date().toISOString()}] stopping the task launcher app...`);
}).on("stopped", () => {
    console.log(`[${new Date().toISOString()}] task launcher app has stopped`);
}).on("client-state-change", (newState) => {
    console.log(`[${new Date().toISOString()}] Client state changed: ${newState}`);
}).on("client-ready", () => {
    console.log(`[${new Date().toISOString()}] Client is <<ready>>. Connection ID: ${app.connId}`);
}).on("connection-id-change", (oldConnId, newConnId) => {
    console.log(`[${new Date().toISOString()}] <<connection-id-change>>. ${oldConnId} ==> ${newConnId}`);
}).on("connection-id", (connId) => {
    console.log(`[${new Date().toISOString()}] <<connection-id>>. ConnId: ${connId}`);
}).on("ping", (timestamp) => {
    console.log(`[${new Date().toISOString()}] <<ping>> received from the SSE server at ${timestamp}`);
}).on("task-dispatch-received", (j, t) => {
    console.log(`<<task-dispatch-received>> Task (${j}, ${t}) dispatch received.`);
}).on("task-launched", (j, t, pid) => {
    if (app.usedTaskSlots > app.allocatedTaskSlots) {
        console.error(`[${new Date().toISOString()}] !!! used task slots (${app.usedTaskSlots}) exceeded allocated task slots (${app.allocatedTaskSlots}) !!!`);
    }
    console.log(`<<task-launched>> Task (${j}, ${t}) launched. pid=${pid}`);
}).on("task-finished", (j, t, pid, durationMS, code) => {
    console.log(`<<task-finished>> Task (${j}, ${t}) finished. pid=${pid}, durationMS=${durationMS}, code=${code}`);
}).on("task-launch-error", (j, t, errorType, cause) => {
    console.error(`[${new Date().toISOString()}] <<task-launch-error>> Failed to launch task (${j}, ${t}). Error: ${errorType}, Cause: ${cause}`);
}).on("job-processes-kill-received", (jobId) => {
    console.log(`[${new Date().toISOString()}] <<job-processes-kill-received>> Received request to kill processes for job ${jobId}`);
}).on("job-processes-killed", (jobId, numProcesses) => {
    if (numProcesses > 0) {
        console.log(`[${new Date().toISOString()}] <<job-processes-killed>> for job ${jobId}. Number of processes killed: ${numProcesses}`);
    } else {
        console.log(`[${new Date().toISOString()}] <<job-processes-killed>> for job ${jobId}. No processes were killed.`);
    }
}).on("system-load-pooled", (info) => {
    //console.log(`<<system-load-pooled>> current loading: ${JSON.stringify(info)}`);
}).on("system-load-monitor-error", (error) => {
    console.error(`[${new Date().toISOString()}] <<system-load-monitor-error>> System load monitor error: ${error.message}`);
});
app.start();    // Start the app (and the underlying HTTP server)

const shutdownTimeoutMS = 10_000;
const shutdownProc = () => app.stop()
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
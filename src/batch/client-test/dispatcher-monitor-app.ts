import {Client} from "../../sse-request/client.js";
import { QueueJSON, NodesTrackerJSON, DispatcherStates, JobKillStatRow } from "../types.js";
import { gracefulAppShutdownHandler } from "../../app-shutdown.js";

const EVENT_URL = process.env.EVENT_URL || `http://localhost:8080/dispatcher/events`;
const ACCESS_TOKEN = process.env.ACCESS_TOKEN || null;

if (!ACCESS_TOKEN) {
    throw new Error("ACCESS_TOKEN environment variable is required");
}

console.log(`EVENT_URL=${EVENT_URL}`);

const client = new Client(EVENT_URL, ACCESS_TOKEN);
client.on("ready", () => {
    console.log("Client is ready");
}).on("connection-id", (connId) => {
    console.log("Connection ID received:", connId);
}).on("connection-id-change", (oldConnId, newConnId) => {
    console.log("Connection ID changed from", oldConnId, "to", newConnId);
}).on("event-notify", (event, data) => {
    console.log(`Event notify received: <<${event}>>`);
    if (event === "queue-change") {
        const d = data as QueueJSON;
        console.log(`closed=${d.closed}`);
        console.log(`numJobs=${d.numJobs}`);
        console.log(`numTasks=${d.numTasks}`);
        console.table(d.jobs);
    } else if (event === "nodes-change") {
        const d = data as NodesTrackerJSON;
        console.log(`numNodes=${d.numNodes}`);
        console.log(`numAvailableTaskSlots=${d.numAvailableTaskSlots}`);
        console.log(`numUsedTaskSlots=${d.numUsedTaskSlots}`);
        console.log(`allocatedTaskSlots=${d.allocatedTaskSlots}`);
        console.log(`numUsableTaskSlots=${d.numUsableTaskSlots}`);
        console.log(`utilization=${d.utilization}`);
        console.table(d.nodes);
    } else if (event === "dispatcher-change") {
        const d = data as DispatcherStates;
        console.log(`enabled=${d.enabled}`);
        console.log(`dispatching=${d.dispatching}`);
    } else if (event === "job-killer-change") {
        const d = data as JobKillStatRow[];
        console.table(d);
    }
}).on("ping", (timestamp) => {
    console.log("Ping received at:", timestamp);
}).connect();

const shutdownTimeoutMS = 10_000;
const shutdownProc = async () => {
    const clientClosePromise = new Promise<void>((resolve) => {
        client.close();
        resolve();
    });
    await Promise.all([
        clientClosePromise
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
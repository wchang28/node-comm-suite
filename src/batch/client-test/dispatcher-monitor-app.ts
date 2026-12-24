import {Client} from "../../sse-request/client.js";
import { QueueJSON, NodesTrackerJSON, DispatcherStates, JobKillStatRow } from "../types.js";

const POOL_ID = process.env.POOL_ID || null;
const BASE_URL = process.env.BASE_URL || `http://localhost:4040`;
const ACCESS_TOKEN = process.env.ACCESS_TOKEN || null;

if (!POOL_ID) {
    throw new Error("POOL_ID environment variable is required");
}

if (!ACCESS_TOKEN) {
    throw new Error("ACCESS_TOKEN environment variable is required");
}

const EVENT_URL = `${BASE_URL}/services/pool/${POOL_ID}/dispatcher/events`;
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

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sig, () => {
        console.log(`${sig} received, shutting down...`);
        const promise = new Promise<void>((resolve) => {
            client.close();
            resolve();
        });
        promise.then(() => {
            console.log(`Shutdown complete.`);
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 10_000).unref();
    });
}
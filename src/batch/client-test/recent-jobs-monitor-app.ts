import {Client} from "../../sse-request/client.js";
import {Job} from "../types.js";

const ACCESS_TOKEN = process.env.ACCESS_TOKEN || null;
const EVENT_URL = process.env.EVENT_URL || "http://localhost:8080/recent-jobs/events";

console.log("ACCESS_TOKEN:", ACCESS_TOKEN);

const client = new Client(EVENT_URL, ACCESS_TOKEN);
client.on("ready", () => {
    console.log("Client is ready");
}).on("connection-id", (connId) => {
    console.log("Connection ID received:", connId);
}).on("connection-id-change", (oldConnId, newConnId) => {
    console.log("Connection ID changed from", oldConnId, "to", newConnId);
}).on("event-notify", (event, data) => {
    console.log(`Event notify received: <<${event}>>`);
    const d = data as Job[];
    console.table(d);
}).on("ping", (timestamp) => {
    console.log("Ping received at:", timestamp);
}).connect();

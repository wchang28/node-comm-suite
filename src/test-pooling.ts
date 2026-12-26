import { sleep } from "./utils.js";
import {Pooling} from "./pooling.js";
import { gracefulAppShutdownHandler } from "./app-shutdown.js";

async function callback() {
    console.log(`[${new Date().toISOString()}] Hi`);
    await sleep(5000);
    return 1;
}

const sleepIntervalMS = 2000;
const pooling = new Pooling<number>(callback, sleepIntervalMS);

pooling.on("started", () => {
    console.log(`[${new Date().toISOString()}] Pooling <<started>>`);
}).on("stopping", () => {
    console.log(`[${new Date().toISOString()}] Pooling <<stopping>>...`);
}).on("stopped", () => {
    console.log(`[${new Date().toISOString()}] Pooling <<stopped>>`);
}).on("calling-callback", () => {
    console.log(`[${new Date().toISOString()}] Calling callback...`);
}).on("callback-returned", (result, error) => {
    console.log(`[${new Date().toISOString()}] Callback returned. Result:`, result, "Error:", error);
}).on("sleeping", () => {
    console.log(`[${new Date().toISOString()}] <<sleeping>> for ${sleepIntervalMS}ms...`);
}).on("waking-up", () => {
    console.log(`[${new Date().toISOString()}] <<sleep waking up>>`);
    console.log("");
}).on("sleep-interrupted", () => {
    console.log(`[${new Date().toISOString()}] <<sleep interrupted>>`);
}).on("loop-entered", () => {
    console.log(`[${new Date().toISOString()}] <<loop-entered>>`);
    console.log("");
}).on("loop-exited", () => {
    console.log(`[${new Date().toISOString()}] <<loop-exited>>`);
}).start();

const shutdownTimeoutMS = 10_000;
const shutdownProc = async () => {
    await Promise.all([
        pooling.stop()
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
import {EventEmitter} from "node:events";

export type AppShutdownProc = () => Promise<void>;

export interface AppShutdownEvents {
    "signal-received": (signal: NodeJS.Signals) => void;
    "shutdown-sequence-started": () => void;
    "successful-shutdown": () => void;
    "error-shutdown": (error: any) => void;
    "shutdown-timeout": (shutdownTimeoutMS: number) => void;
    "app-exit": (code: number) => void;
    "already-shutting-down": () => void;
}

export interface IAppShutdown {
    on<K extends keyof AppShutdownEvents>(event: K, listener: AppShutdownEvents[K]): this;
}

class AppShutdown extends EventEmitter implements IAppShutdown {
    private _isShuttingDown: boolean = false;
    constructor() {
        super();
    }
    on<K extends keyof AppShutdownEvents>(event: K, listener: AppShutdownEvents[K]): this {
        return super.on(event, listener);
    }
    emit<K extends keyof AppShutdownEvents>(event: K, ...args: Parameters<AppShutdownEvents[K]>) {
        return super.emit(event, ...args);
    }
    safeEmit<K extends keyof AppShutdownEvents>(event: K, ...args: Parameters<AppShutdownEvents[K]>) {
        try {
            this.emit(event, ...args);
        } catch (err) {
            console.error(`[${new Date().toISOString()}] Error during event emission:`, err);
        }
    }
    async shutdown(
        signal: NodeJS.Signals,
        appShutdownProc: AppShutdownProc,
        shutdownTimeoutMS: number
    ) {
        this.safeEmit("signal-received", signal);
		if (this._isShuttingDown) {
            this.safeEmit("already-shutting-down");
            return;
        }
		this._isShuttingDown = true;
        
        this.safeEmit("shutdown-sequence-started");
        let exitCode = 0;
        const exitApp = () => {
            this.safeEmit("app-exit", exitCode);
            process.exit(exitCode);
        };
        // Set up a shutdown timeout to force exit if shutdown takes too long
        const shutdownTimeout = setTimeout(() => {
			this.safeEmit("shutdown-timeout", shutdownTimeoutMS);
			exitCode = 1;
            exitApp();
		}, shutdownTimeoutMS);

		// Prevent the timer from keeping the event loop alive unnecessarily
		shutdownTimeout.unref();

		try {
			await appShutdownProc();
			this.safeEmit("successful-shutdown");
			exitCode = 0;
		} catch (err) {
			this.safeEmit("error-shutdown", err as any);
			exitCode = 1;
		} finally {
			clearTimeout(shutdownTimeout);
			exitApp();
		}
    }
}

const appShutdown = new AppShutdown();  // singleton instance

// Provides a handler for graceful application shutdown
export function gracefulAppShutdownHandler(
    appShutdownProc: AppShutdownProc,
    shutdownTimeoutMS: number = 10_000
) {
    // Register signal handlers for graceful shutdown
    for (const sig of ['SIGTERM', 'SIGINT'] as const) {
        process.once(sig, () => {
            appShutdown.shutdown(sig, appShutdownProc, shutdownTimeoutMS);
        });
    }
    return appShutdown as IAppShutdown;
}
//import { EventEmitter } from 'node:events';
import { EventEmitter } from './browser-compatible/events.js';
import { Signaling } from './signaling.js';

export interface PoolingEvents<T> {
    "started": () => void;
    "stopping": () => void;
    "stopped": () => void;
    "loop-entered": () => void;
    "loop-exited": () => void;
    "calling-callback": () => void;
    "callback-returned": (result: T | null, error: any) => void;
    "sleeping": () => void;
    "waking-up": () => void;
    "sleep-interrupted": () => void;
}

export class Pooling<T> extends EventEmitter {
    private _running: boolean = false;
    private _looping: boolean = false;
    private _exitSleepSignaling: Signaling = new Signaling();

    constructor(private readonly callback: () => Promise<T>, private readonly intervalMs: number = 1000) {
        super();
        if (intervalMs <= 0) {
            throw new Error(`intervalMS (${intervalMs}) must be greater than 0`);
        }
    }

    get running(): boolean {
        return this._running;
    }
    private set running(value: boolean) {
        if (this._running != value) {
            this._running = value;
            this.safeEmit(value ? "started" : "stopping");
        }
    }
    get looping(): boolean {
        return this._looping;
    }
    private set looping(value: boolean) {
        if (this._looping != value) {
            this._looping = value;
            this.safeEmit(value ? "loop-entered" : "loop-exited");
        }
    }

    start(): void {
        if (!this.running) {
            this.running = true;
            this.loop();
        }
    }

    async stop() {
        if (this.running) {
            this.running = false;
            if (this.looping) {
                const loopExitPromise = new Promise<void>((resolve) => {
                    this.once('loop-exited', () => {
                        resolve();
                    });
                    this._exitSleepSignaling.signal();  // Signal to exit sleep if currently sleeping
                });
                await loopExitPromise;
            }
            this.safeEmit("stopped");
        }
    }

    private async sleep() {
        this.safeEmit("sleeping");
        const sleepPromise = new Promise<boolean>((resolve) => {
            const sleepTimer = setTimeout(() => {
                resolve(false);
            }, this.intervalMs);
            this._exitSleepSignaling.once('signaled', () => {
                clearTimeout(sleepTimer);
                resolve(true);
            });
        });
        const interrupted = await sleepPromise;
        this._exitSleepSignaling.removeAllListeners();
        this.safeEmit(interrupted ? "sleep-interrupted" : "waking-up");
    }

    private async loop() {
        this.looping = true;
        while (this.running) {
            this.safeEmit("calling-callback");
            try {
                const result = await this.callback();
                this.safeEmit("callback-returned", result, null);
            } catch (error) {
                this.safeEmit("callback-returned", null, error);
            }
            if (this.running) {
                await this.sleep();
            }
        }
        this.looping = false;
    }

    on<K extends keyof PoolingEvents<T>>(
        event: K,
        listener: PoolingEvents<T>[K]
    ): this {
        return super.on(event, listener);
    }
    off<K extends keyof PoolingEvents<T>>(
        event: K,
        listener: PoolingEvents<T>[K]
    ): this {
        return super.off(event, listener);
    }
    once<K extends keyof PoolingEvents<T>>(
        event: K,
        listener: PoolingEvents<T>[K]
    ): this {
        return super.once(event, listener);
    }
    emit<K extends keyof PoolingEvents<T>>(
        event: K,
        ...args: Parameters<PoolingEvents<T>[K]>
    ): boolean {
        return super.emit(event, ...args);
    }
    safeEmit<K extends keyof PoolingEvents<T>>(
        event: K,
        ...args: Parameters<PoolingEvents<T>[K]>
    ): void {
        try {
            this.emit(event, ...args);
        } catch (error) {
            console.error(`Error emitting event "${String(event)}":`, error);
        }
    }
}
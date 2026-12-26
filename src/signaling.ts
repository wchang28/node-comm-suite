//import { EventEmitter } from 'node:events';
import { EventEmitter } from './browser-compatible/events.js';

export interface SignalingEvents {
    "signaled": () => void;
}

export class Signaling extends EventEmitter {
    constructor() {
        super();
    }
    signal() {
        this.safeEmit('signaled');
    }
    on<K extends keyof SignalingEvents>(
        event: K,
        listener: SignalingEvents[K]
    ): this {
        return super.on(event, listener);
    }
    off<K extends keyof SignalingEvents>(
        event: K,
        listener: SignalingEvents[K]
    ): this {
        return super.off(event, listener);
    }
    once<K extends keyof SignalingEvents>(
        event: K,
        listener: SignalingEvents[K]
    ): this {
        return super.once(event, listener);
    }
    emit<K extends keyof SignalingEvents>(
        event: K,
        ...args: Parameters<SignalingEvents[K]>
    ): boolean {
        return super.emit(event, ...args);
    }
    safeEmit<K extends keyof SignalingEvents>(
        event: K,
        ...args: Parameters<SignalingEvents[K]>
    ): void {
        try {
            this.emit(event, ...args);
        } catch (error) {
            console.error(`Error emitting event "${String(event)}":`, error);
        }
    }
}
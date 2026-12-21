import type { PoolDef, PoolId, PoolPlatform} from './types.js';
import { type IJobDBPool, jobDBPoolFactory } from '../job-db-pool.js';
import {promises as fs} from 'node:fs';
import {EventEmitter} from 'node:events';
import { type SupportedDBType } from '../../db-types.js';

export interface PoolJSON {
    poolId: PoolId;
    poolName: string;
    dispatcherBaseUrl: string;
    platform: PoolPlatform;
    dbType: SupportedDBType;
}

export interface PoolsLoaderEvents {
    "idle": () => void;
    "busy": () => void;
    "loading": () => void;
    "loaded": (poolDefs: PoolDef[]) => void;
}

export interface IPoolsLoader {
    load(poolDefsFilePath: string): Promise<void>;
    close(): Promise<void>;
    getJSON(): Promise<PoolJSON[]>;
    getPoolDef(poolId: PoolId): Promise<PoolDef>;
    getPoolJSON(poolId: PoolId): Promise<PoolJSON>;
    getJobDBPool(poolId: PoolId): Promise<IJobDBPool>;
    isValidPool(poolId: PoolId): Promise<boolean>;
    on<K extends keyof PoolsLoaderEvents>(
        event: K,
        listener: PoolsLoaderEvents[K]
    ): this;
    off<K extends keyof PoolsLoaderEvents>(
        event: K,
        listener: PoolsLoaderEvents[K]
    ): this;
    once<K extends keyof PoolsLoaderEvents>(
        event: K,
        listener: PoolsLoaderEvents[K]
    ): this;
}

class PoolsLoader extends EventEmitter implements IPoolsLoader {
    private _idle: boolean = true;
    private _poolDefs: PoolDef[] = [];
    private _poolDefMap: Record<PoolId, PoolDef> = {};
    private _jobDBPools: Record<PoolId, IJobDBPool> = {};
    constructor() {
        super();
    }
    on<K extends keyof PoolsLoaderEvents>(
        event: K,
        listener: PoolsLoaderEvents[K]
    ): this {
        return super.on(event, listener);
    }
    off<K extends keyof PoolsLoaderEvents>(
        event: K,
        listener: PoolsLoaderEvents[K]
    ): this {
        return super.off(event, listener);
    }
    emit<K extends keyof PoolsLoaderEvents>(
        event: K,
        ...args: Parameters<PoolsLoaderEvents[K]>
    ): boolean {
        return super.emit(event, ...args);
    }
    once<K extends keyof PoolsLoaderEvents>(
        event: K,
        listener: PoolsLoaderEvents[K]
    ): this {
        return super.once(event, listener);
    }
    safeEmit<K extends keyof PoolsLoaderEvents>(
        event: K,
        ...args: Parameters<PoolsLoaderEvents[K]>
    ): void {
        try {
            super.emit(event, ...args);
        } catch (err) {
            console.error(`PoolsLoader "${event}" listener threw:`, err);
        }
    }
    get idle(): boolean {
        return this._idle;
    }
    private set idle(value: boolean) {
        const oldValue = this._idle;
        this._idle = value;
        if (oldValue !== value) {
            this.safeEmit(value ? "idle" : "busy");
        }
    }
    private async cleanUpImpl() {
        this._poolDefs = [];
        this._poolDefMap = {};
        const ps: Promise<void>[] = [];
        for (const poolId in this._jobDBPools) {
            const jobDBPool = this._jobDBPools[poolId];
            ps.push(jobDBPool.close());
        }
        await Promise.all(ps);
        this._jobDBPools = {};
    }
    private async loadPoolDefsImpl(poolDefsFilePath: string) {
        try {
            await fs.access(poolDefsFilePath);
            const parsedPools = JSON.parse(await fs.readFile(poolDefsFilePath, "utf8")) as PoolDef[];
            this._poolDefs = parsedPools;
            this._poolDefMap = {};
            this._poolDefs.forEach(poolDef => {
                this._poolDefMap[poolDef.poolId] = poolDef;
            });
            this._poolDefs.forEach(poolDef => {
                const {type, poolConfig, schema} = poolDef.dbConfig;
                this._jobDBPools[poolDef.poolId] = jobDBPoolFactory(type, poolConfig, schema);
            });
        } catch (error) {
            console.error(`Failed to load pool definitions from ${poolDefsFilePath}: ${error}`);
            throw error;
        }
    }
    async forIdle(): Promise<void> {
        if (!this.idle) {
            await new Promise<void>((resolve) => {
                this.once("idle", resolve);
            });
        }
    }
    async load(poolDefsFilePath: string) {
        await this.forIdle();
        this.idle = false;
        try {
            this.safeEmit("loading");
            await this.cleanUpImpl();
            await this.loadPoolDefsImpl(poolDefsFilePath);
            this.safeEmit("loaded", this._poolDefs);
        } finally {
            this.idle = true;
        }
    }
    private poolDefToJSON(poolDef: PoolDef): PoolJSON {
        return {
            poolId: poolDef.poolId,
            platform: poolDef.platform,
            poolName: poolDef.poolName,
            dispatcherBaseUrl: poolDef.dispatcherBaseUrl,
            dbType: poolDef.dbConfig.type
        };
    }
    async getJSON() {
        await this.forIdle();
        return this._poolDefs.map(poolDef => this.poolDefToJSON(poolDef));
    }
    async getPoolDef(poolId: PoolId) {
        await this.forIdle();
        if (!this._poolDefMap[poolId]) {
            throw new Error(`Pool definition for poolId ${poolId} not found`);
        }
        return this._poolDefMap[poolId];
    }
    async getPoolJSON(poolId: PoolId) {
        const poolDef = await this.getPoolDef(poolId);
        return this.poolDefToJSON(poolDef);
    }
    async getJobDBPool(poolId: PoolId) {
        await this.forIdle();
        if (!this._jobDBPools[poolId]) {
            throw new Error(`Job DB pool for poolId ${poolId} not found`);
        }
        return this._jobDBPools[poolId];
    }
    async isValidPool(poolId: PoolId) {
        await this.forIdle();
        return !!this._poolDefMap[poolId];
    }
    async close() {
        await this.forIdle();
        this.idle = false;
        try {
            await this.cleanUpImpl();
        } finally {
            this.idle = true;
        }
    }
}
    
const _poolLoader = new PoolsLoader();

export function getPoolsLoader(): IPoolsLoader {
    return _poolLoader;
}
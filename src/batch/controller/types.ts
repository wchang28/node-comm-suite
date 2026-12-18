import { DBConfig } from '../../db-types.js';

export type PoolId = string;
export type PoolPlatform = "windows" | "linux";

export interface PoolDef {
    poolId: PoolId;
    poolName: string;
    baseUrl: string;
    platform: PoolPlatform;
    dbConfig: DBConfig;
}
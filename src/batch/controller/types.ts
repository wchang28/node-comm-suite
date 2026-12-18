import { DBConfig } from '../../db-types.js';

export type PoolId = string;

export interface PoolDef {
    poolId: PoolId;
    poolName: string;
    baseUrl: string;
    platform: "windows" | "linux";
    dbConfig: DBConfig;
}
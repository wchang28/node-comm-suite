import sql from 'mssql';
import pg from 'pg';

export type SupportedDBType = "mssql" | "postgresql";

export type MSSQLPoolConfig = sql.config;
export type PostgresPoolConfig = pg.PoolConfig;

export interface DBConfig {
    type: SupportedDBType;
    poolConfig: MSSQLPoolConfig | PostgresPoolConfig;
    schema: string;
}
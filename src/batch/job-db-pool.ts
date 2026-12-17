import type { JobId, Task, Job } from "./types.js";
import type { SupportedDBType } from "../db-types.js";
import assert from "node:assert";
import sql from 'mssql';
import pg from 'pg';

export interface IJobDBPool {
    close(): Promise<void>;
    createNewJob(userId: string, userName: string, description?: string | null, tag?: string | null): Promise<Job>;
    appendTasksPageToJob(jobId: JobId, tasks: Task[]): Promise<Job>;
    getJob(jobId: JobId): Promise<Job>;
    deleteJob(jobId: JobId): Promise<Job>;
    abortJob(userId: string, userName: string, jobId: JobId): Promise<Job>;
    replicateJob(userId: string, userName: string, jobId: JobId, failedTasksOnly: boolean): Promise<Job>;
    getMostRecentJobs(limit: number): Promise<Job[]>;
}

class JobDBPoolBase {
    constructor(public readonly schema: string) {
    }
    protected handleJobActionResult(rows: Job[], jobId: JobId|null|undefined = null , actiion: string|undefined = "(unknown)") {
        if (rows.length === 0) {    // No rows returned
            if (jobId === null || jobId === undefined)
                throw new Error(`Failed to create new job`);
            else {
                throw new Error(`Invalid job id (${jobId})`);
            }
        }
        assert(rows.length === 1, `Unexpected number of rows (${rows.length}) returned from ${actiion}`);
        return rows[0];
    }
}

/**
 * This class implements the IJobDBPool interface for Microsoft SQL Server using the 'mssql' library.
 */
class MSSQLJobDBPool extends JobDBPoolBase implements IJobDBPool {
    private _poolReady: Promise<sql.ConnectionPool>;
    constructor(config: sql.config, schema: string = "dbo") {
        super(schema);
        this._poolReady = sql.connect(config);
    }
    async close() {
        const pool = await this._poolReady;
        await pool.close();
    }
    async createNewJob(userId: string, userName: string, description?: string | null, tag?: string | null) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('userId', sql.VarChar(100), userId)
            .input('userName', sql.VarChar(200), userName)
            .input('description', sql.VarChar(250), description ? description : null)
            .input('tag', sql.VarChar(250), tag ? tag : null)
            .execute(`${this.schema}.stp_job_create_new`);
        const rows = result.recordset as Job[];
        return this.handleJobActionResult(rows, null, "createNewJob");
    }
    async appendTasksPageToJob(jobId: JobId, tasks: Task[]) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('jobId', sql.BigInt, jobId)
            .input('tasks', sql.VarChar(sql.MAX), JSON.stringify(tasks))
            .execute(`${this.schema}.stp_job_append_tasks_page`);
        const rows = result.recordset as Job[];
        return this.handleJobActionResult(rows, jobId, 'appendTasksPageToJob');
    }
    async getJob(jobId: JobId) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('jobId', sql.BigInt, jobId)
            .execute(`${this.schema}.stp_job_get`);
        const rows = result.recordset as Job[];
        return this.handleJobActionResult(rows, jobId, 'getJob');
        
    }
    async deleteJob(jobId: JobId) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('jobId', sql.BigInt, jobId)
            .execute(`${this.schema}.stp_job_delete`);
        const rows = result.recordset as Job[];
        return this.handleJobActionResult(rows, jobId, 'deleteJob');
    }
    async abortJob(userId: string, userName: string,jobId: JobId) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('userId', sql.VarChar(100), userId)
            .input('userName', sql.VarChar(200), userName)
            .input('jobId', sql.BigInt, jobId)
            .execute(`${this.schema}.stp_job_abort`);
        const rows = result.recordset as Job[];
        return this.handleJobActionResult(rows, jobId, 'abortJob');
    }
    async replicateJob(userId: string, userName: string, jobId: JobId, failedTasksOnly: boolean) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('userId', sql.VarChar(100), userId)
            .input('userName', sql.VarChar(200), userName)
            .input('jobId', sql.BigInt, jobId)
            .input('failedTasksOnly', sql.Bit, failedTasksOnly)
            .execute(`${this.schema}.stp_job_replicate`);
        const rows = result.recordset as Job[];
        return this.handleJobActionResult(rows, jobId, 'replicateJob');
    }
    async getMostRecentJobs(limit: number) {
        const pool = await this._poolReady;
        const result = await pool.request()
            .input('limit', sql.Int, limit)
            .query(`SELECT TOP (@limit) * FROM ${this.schema}.v_pool_jobs_view (NOLOCK) ORDER BY jobId DESC`)
        const rows = result.recordset as Job[];
        return rows;
    }
}

/**
 * This class implements the IJobDBPool interface for PostgreSQL using the 'pg' library.
 */
class PostgresJobDBPool extends JobDBPoolBase implements IJobDBPool {
    private _pool: pg.Pool;
    constructor(config: pg.PoolConfig, schema: string = "public") {
        super(schema);
        this._pool = new pg.Pool(config);
    }
    async close() {
        await this._pool.end();
    }
    async createNewJob(userId: string, userName: string, description?: string | null, tag?: string | null)  {
        const result = await this._pool.query(`CALL ${this.schema}.stp_job_create_new($1, $2, $3, $4)`, [userId, userName, description ? description : null, tag ? tag : null]);
        const rows = result.rows as Job[];
        return this.handleJobActionResult(rows, null, 'createNewJob');
    }
    async appendTasksPageToJob(jobId: JobId, tasks: Task[]) {
        const result = await this._pool.query(`CALL ${this.schema}.stp_job_append_tasks_page($1, $2)`, [jobId, JSON.stringify(tasks)]);
        const rows = result.rows as Job[];
        return this.handleJobActionResult(rows, jobId, 'appendTasksPageToJob');
    }
    async getJob(jobId: JobId) {
        const result = await this._pool.query(`CALL ${this.schema}.stp_job_get($1)`, [jobId]);
        const rows = result.rows as Job[];
        return this.handleJobActionResult(rows, jobId, 'getJob');
    }
    async deleteJob(jobId: JobId) {
        const result = await this._pool.query(`CALL ${this.schema}.stp_job_delete($1)`, [jobId]);
        const rows = result.rows as Job[];
        return this.handleJobActionResult(rows, jobId, 'deleteJob');
    }
    async abortJob(userId: string, userName: string, jobId: JobId) {
        const result = await this._pool.query(`CALL ${this.schema}.stp_job_abort($1, $2, $3)`, [userId, userName, jobId]);
        const rows = result.rows as Job[];
        return this.handleJobActionResult(rows, jobId, 'abortJob');
    }
    async replicateJob(userId: string, userName: string, jobId: JobId, failedTasksOnly: boolean) {
        const result = await this._pool.query(`CALL ${this.schema}.stp_job_replicate($1, $2, $3, $4)`, [userId, userName, jobId, failedTasksOnly]);
        const rows = result.rows as Job[];
        return this.handleJobActionResult(rows, jobId, 'replicateJob');
    }
    async getMostRecentJobs(limit: number) {
        const result = await this._pool.query(`SELECT * FROM ${this.schema}.v_pool_jobs_view ORDER BY "jobId" DESC LIMIT $1`, [limit]);
        const rows = result.rows as Job[];
        return rows;
    }
}

export function jobDBPoolFactory(
    dbType: SupportedDBType,
    config: sql.config | pg.PoolConfig,
    schema: string
): IJobDBPool {
    if (dbType === "mssql") {
        return new MSSQLJobDBPool(config as sql.config, schema);
    } else if (dbType === "postgresql") {
        return new PostgresJobDBPool(config as pg.PoolConfig, schema);
    } else {
        throw new Error(`Unsupported database type: ${dbType}`);
    }
}
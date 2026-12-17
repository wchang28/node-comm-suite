import type { Request } from 'express';
import type { IPoolDataPlaneDBPool } from './db-pools.js';
import type { User, Job, NodeInfoRow, IDispatcherAbstraction, JobId } from '../types.js';
import type { SelfFetchFunction } from './types.js';

export class RequestGetSet {
    constructor(private _request: Request) {
    }

    get poolDataPlaneDBPool(): IPoolDataPlaneDBPool {
        return (this._request as any as { poolDataPlaneDBPool: IPoolDataPlaneDBPool }).poolDataPlaneDBPool;
    }
    set poolDataPlaneDBPool(pool: IPoolDataPlaneDBPool) {
        (this._request as any as { poolDataPlaneDBPool: IPoolDataPlaneDBPool }).poolDataPlaneDBPool = pool;
    }
    get user(): User {
        return (this._request as any as { user: User }).user;
    }
    set user(user: User) {
        (this._request as any as { user: User }).user = user;
    }
    get dispatcher(): IDispatcherAbstraction {
        return (this._request as any as { dispatcher: IDispatcherAbstraction }).dispatcher;
    }
    set dispatcher(dispatcher: IDispatcherAbstraction) {
        (this._request as any as { dispatcher: IDispatcherAbstraction }).dispatcher = dispatcher;
    }
    get defaultMostRecentJobsLimit(): number {
        return (this._request as any as { mostRecentJobsLimit: number }).mostRecentJobsLimit;
    }
    set defaultMostRecentJobsLimit(limit: number) {
        (this._request as any as { mostRecentJobsLimit: number }).mostRecentJobsLimit = limit;
    }
    get job(): Job {
        return (this._request as any as { job: Job }).job;
    }
    set job(job: Job) {
        (this._request as any as { job: Job }).job = job;
    }
    get node(): NodeInfoRow {
        return (this._request as any as { node: NodeInfoRow }).node;
    }
    set node(node: NodeInfoRow) {
        (this._request as any as { node: NodeInfoRow }).node = node;
    }
    get jobId(): JobId {
        return (this._request as any as { jobId: JobId }).jobId;
    }
    set jobId(jobId: JobId) {
        (this._request as any as { jobId: JobId }).jobId = jobId;
    }
    get fetchSelf(): SelfFetchFunction {
        return (this._request as any as { fetchSelf: SelfFetchFunction }).fetchSelf;
    }
    set fetchSelf(fetchSelf: SelfFetchFunction) {
        (this._request as any as { fetchSelf: SelfFetchFunction }).fetchSelf = fetchSelf;
    }
}

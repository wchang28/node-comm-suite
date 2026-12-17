import type { Request } from 'express';
import type { IJobDBPool } from '../job-db-pool.js';
import type { User, Job, IDispatcherAbstraction} from '../types.js';
import type { SelfFetchFunction } from '../types.js';

export class RequestGetSet {
    constructor(private _request: Request) {
    }
    get jobDBPool(): IJobDBPool {
        return (this._request as any as { jobDBPool: IJobDBPool }).jobDBPool;
    }
    set jobDBPool(pool: IJobDBPool) {
        (this._request as any as { jobDBPool: IJobDBPool }).jobDBPool = pool;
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
    get fetchSelf(): SelfFetchFunction {
        return (this._request as any as { fetchSelf: SelfFetchFunction }).fetchSelf;
    }
    set fetchSelf(fetchSelf: SelfFetchFunction) {
        (this._request as any as { fetchSelf: SelfFetchFunction }).fetchSelf = fetchSelf;
    }
}

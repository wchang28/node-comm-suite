import type { Request } from 'express';
import type { IJobDBPool } from '../job-db-pool.js';
import type { User, Job, IDispatcherAbstraction, Authorization, SelfFetchFunction} from '../types.js';
import { UserJSONEncodedInBearerToken } from '../user-json-encoded-in-bearer-token.js';
import {PoolDef} from './types.js';

export class RequestGetSet {
    constructor(private _request: Request) {
    }
    get poolDefsFilePath(): string {
        return (this._request as any as { poolDefsFilePath: string }).poolDefsFilePath;
    }
    set poolDefsFilePath(path: string) {
        (this._request as any as { poolDefsFilePath: string }).poolDefsFilePath = path;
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
    get authorizationForDispatcher(): Authorization {
        return (new UserJSONEncodedInBearerToken()).makeAuthorizationHeader(this.user);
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
    get poolDef(): PoolDef {
        return (this._request as any as { poolDef: PoolDef }).poolDef;
    }
    set poolDef(poolDef: PoolDef) {
        (this._request as any as { poolDef: PoolDef }).poolDef = poolDef;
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

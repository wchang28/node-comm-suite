import type { Request } from 'express';
import type { IJobDBPool } from '../job-db-pool.js';
import type { User, Job, IDispatcherAbstractionForController, Authorization, SelfFetchFunction} from '../types.js';
import type {UserTokenForwardMethod} from './app-config.js';
import { UserJSONEncodedInBearerToken } from '../user-json-encoded-in-bearer-token.js';
import {PoolId} from './types.js';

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
    get userTokenForwardMethod(): UserTokenForwardMethod {
        return (this._request as any as { userTokenForwardMethod: UserTokenForwardMethod }).userTokenForwardMethod;
    }
    set userTokenForwardMethod(method: UserTokenForwardMethod) {
        (this._request as any as { userTokenForwardMethod: UserTokenForwardMethod }).userTokenForwardMethod = method;
    }
    get userAuthorizationForDispatcher(): Authorization {
        const forwardMethod = this.userTokenForwardMethod;
        if (forwardMethod == "user-json-encoded-in-bearer-token")
            return (new UserJSONEncodedInBearerToken()).makeAuthorizationHeader(this.user);
        else if (forwardMethod == "pass-through") {
            return this._request.headers.authorization ?? '';
        }
        throw new Error(`Unsupported user token forward method: ${forwardMethod}`);
    }
    get internalSystemsAuthorization(): Authorization | null {
        return (this._request as any as { internalSystemAuthorization: Authorization | null }).internalSystemAuthorization;
    }
    set internalSystemsAuthorization(auth: Authorization | null) {
        (this._request as any as { internalSystemAuthorization: Authorization | null }).internalSystemAuthorization = auth;
    }
    get dispatcher(): IDispatcherAbstractionForController {
        return (this._request as any as { dispatcher: IDispatcherAbstractionForController }).dispatcher;
    }
    set dispatcher(dispatcher: IDispatcherAbstractionForController) {
        (this._request as any as { dispatcher: IDispatcherAbstractionForController }).dispatcher = dispatcher;
    }
    get defaultMostRecentJobsLimit(): number {
        return (this._request as any as { mostRecentJobsLimit: number }).mostRecentJobsLimit;
    }
    set defaultMostRecentJobsLimit(limit: number) {
        (this._request as any as { mostRecentJobsLimit: number }).mostRecentJobsLimit = limit;
    }
    get maxTasksPerPage(): number {
        return (this._request as any as { maxTasksPerPage: number }).maxTasksPerPage;
    }
    set maxTasksPerPage(pageSize: number) {
        (this._request as any as { maxTasksPerPage: number }).maxTasksPerPage = pageSize;
    }
    get poolId(): PoolId {
        return (this._request as any as { poolId: PoolId }).poolId;
    }
    set poolId(poolId: PoolId) {
        (this._request as any as { poolId: PoolId }).poolId = poolId;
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

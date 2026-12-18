import type { Request } from 'express';
import type { User, Job, NodeInfoRow, IDispatcherAbstraction, JobId } from '../types.js';

export class RequestGetSet {
    constructor(private _request: Request) {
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
}

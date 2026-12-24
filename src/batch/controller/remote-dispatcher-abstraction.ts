import { url } from 'inspector/promises';
import type {
    IDispatcherAbstraction,
    QueueJSON,
    NodesTrackerJSON,
    NodeId,
    NodeInfoRow,
    DispatcherJSON,
    JobId,
    Authorization,
    NodeHealthInfo
} from '../types.js';

export class RemoteDispatcherAbstraction implements IDispatcherAbstraction {
    constructor(private readonly baseUrl: string, private readonly authorization: Authorization) {
    }
    private fetchDispatcher<T>(path: string, method: string = 'GET', headers: Record<string, string> = {}, body?:any, params?: Record<string, string>) {
        const url = new URL(`${this.baseUrl}${path}`);
        if (params) {
            Object.entries(params).forEach(([key, value]) => url.searchParams.append(key, value));
        }
        const fetchUrl = url.toString();
        return fetch(fetchUrl, {
            method,
            headers: {
                'Authorization': this.authorization,
                ...headers
            },
            body: body ? JSON.stringify(body) : undefined
        }).then(res => res.json() as Promise<T>);
    }
    private getJobHomePath(jobId: JobId) {
        return `/for-controller/job/${jobId}`;
    }
    async enable() {
        const path = `/dispatcher/enable`;
        return (await this.fetchDispatcher<DispatcherJSON>(path)).states.enabled;
    }
    async disable() {
        const path = `/dispatcher/disable`;
        return (await this.fetchDispatcher<DispatcherJSON>(path)).states.enabled;        
    }
    async isEnabled() {
        return (await this.toJSON()).states.enabled;
    }
    async closeQueue() {
        const path = `/dispatcher/queue/close`;
        return (await this.fetchDispatcher<QueueJSON>(path)).closed;
    }
    async openQueue() {
        const path = `/dispatcher/queue/open`;
        return (await this.fetchDispatcher<QueueJSON>(path)).closed;
    }
    async isQueueClosed() {
        return (await this.queueJSON()).closed;
    }
    async queueJSON() {
        const path = `/dispatcher/queue`;
        return await this.fetchDispatcher<QueueJSON>(path);
    }
    async nodesTrackerJSON() {
        const path = `/dispatcher/node`;
        return await this.fetchDispatcher<NodesTrackerJSON>(path);
    }
    async nodeHealth(nodeId: NodeId) {
        const path = `/dispatcher/node/${nodeId}/health`;
        return await this.fetchDispatcher<NodeHealthInfo | null>(path);
    }
    async nodeJSON(nodeId: NodeId) {
        const path = `/dispatcher/node/${nodeId}`;
        return await this.fetchDispatcher<NodeInfoRow | null>(path);
    }
    setNodesEnabled(nodeIds: NodeId[] | null, enabled: boolean) {
        return new Promise<void>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    async toJSON() {
        const path = `/dispatcher`;
        return await this.fetchDispatcher<DispatcherJSON>(path);
    }
    async queueJob(jobId: JobId, numTasks: number) {
        const path = `${this.getJobHomePath(jobId)}/enqueue`; 
        await this.fetchDispatcher<any>(
            path,
            'POST',
            {"Content-Type": "application/json"},
            { numTasks }
        );
    }
    async killJob(jobId: JobId) {
        const path = `${this.getJobHomePath(jobId)}/kill`;
        await this.fetchDispatcher<any>(path);
    }
}
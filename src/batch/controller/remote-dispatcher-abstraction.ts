import type {
    IDispatcherAbstraction,
    QueueJSON,
    NodesTrackerJSON,
    NodeId,
    NodeInfoRow,
    DispatcherJSON,
    JobId,
    Authorization
} from '../types.js';
import {RequestGetSet} from './request-get-set.js';

export class RemoteDispatcherAbstraction implements IDispatcherAbstraction {
    constructor(private readonly baseUrl: string, private readonly authorization: Authorization) {
    }
    private fetchDispatcher<T>(path: string, method: string = 'GET', headers: Record<string, string> = {}, body?:any, params?: Record<string, string>) {
        const url = new URL(`${this.baseUrl}${path}`);
        if (params) {
            Object.entries(params).forEach(([key, value]) => url.searchParams.append(key, value));
        }
        const fetchUrl = url.toString();
        console.log(`Fetching URL: ${fetchUrl}`);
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
    enable() {
        return new Promise<boolean>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    disable() {
        return new Promise<boolean>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });        
    }
    isEnabled() {
        return new Promise<boolean>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    closeQueue() {
        return new Promise<boolean>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    openQueue() {
        return new Promise<boolean>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    isQueueClosed() {
        return new Promise<boolean>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    queueJSON() {
        return new Promise<QueueJSON>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    nodesTrackerJSON() {
        return new Promise<NodesTrackerJSON>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    nodeJSON(nodeId: NodeId) {
        return new Promise<NodeInfoRow | null>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    setNodesEnabled(nodeIds: NodeId[] | null, enabled: boolean) {
        return new Promise<void>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    toJSON() {
        return new Promise<DispatcherJSON>((resolve, reject) => {
            reject(new Error("Not implemented"));
        });
    }
    async queueJob(jobId: JobId, numTasks: number) {
        const url = `${this.getJobHomePath(jobId)}/enqueue`; 
        await this.fetchDispatcher<any>(
            url,
            'POST',
            {"Content-Type": "application/json"},
            { numTasks }
        );
    }
    async killJob(jobId: JobId) {
        const url = `${this.getJobHomePath(jobId)}/kill`;
        await this.fetchDispatcher<any>(url);
    }
}
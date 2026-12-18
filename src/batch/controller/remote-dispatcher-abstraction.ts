import type {
    IDispatcherAbstraction,
    QueueJSON,
    NodesTrackerJSON,
    NodeId,
    NodeInfoRow,
    DispatcherJSON,
    JobId
} from '../types.js';
import express from 'express';
import {RequestGetSet} from './request-get-set.js';

export class RemoteDispatcherAbstraction implements IDispatcherAbstraction {
    constructor(private readonly baseUrl: string, private readonly _req: express.Request) {
    }
    private get authorization() {
        return new RequestGetSet(this._req).authorizationForDispatcher;
    }
    private fetchDispatcher<T>(path: string, method: string = 'GET', headers: Record<string, string> = {}, body?:any, params?: Record<string, string>) {
        const url = new URL(`${this.baseUrl}${path}`);
        if (params) {
            Object.entries(params).forEach(([key, value]) => url.searchParams.append(key, value));
        }
        return fetch(url.toString(), {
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
        await this.fetchDispatcher<any>(
            `${this.getJobHomePath(jobId)}/enqueue`,
            'POST',
            {"Content-Type": "application/json"},
            { numTasks }
        );
    }
    async killJob(jobId: JobId) {
        await this.fetchDispatcher<any>(`${this.getJobHomePath(jobId)}/kill`);
    }
}
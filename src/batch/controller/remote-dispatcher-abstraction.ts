import { url } from 'inspector/promises';
import type {
    IDispatcherAbstractionForController,
    JobId,
    Authorization
} from '../types.js';

export class RemoteDispatcherAbstraction implements IDispatcherAbstractionForController {
    constructor(
        private readonly baseUrl: string,
        private readonly authorization: Authorization | null
    ) {}
    private fetchDispatcher<T>(
        path: string,
        method: string = 'GET',
        headers: Record<string, string> = {},
        body?:any,
        params?: Record<string, string>
    ) {
        const url = new URL(`${this.baseUrl}${path}`);
        if (params) {
            Object.entries(params).forEach(([key, value]) => url.searchParams.append(key, value));
        }
        const fetchUrl = url.toString();
        const hdrs: Record<string, string> = {
            ...headers
        };
        if (this.authorization) {
            hdrs['Authorization'] = this.authorization;
        }
        return fetch(fetchUrl, {
            method,
            headers: hdrs,
            body: body ? JSON.stringify(body) : undefined
        }).then(res => res.json() as Promise<T>);
    }
    private get forControlerHomePath() {
        return `/internal/controller`;
    }
    private getJobHomePath(jobId: JobId) {
        return `${this.forControlerHomePath}/job/${jobId}`;
    }
    async isQueueClosed() {
        const path = `${this.forControlerHomePath}/queue-closed`;
        return await this.fetchDispatcher<boolean>(path, "GET");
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
        await this.fetchDispatcher<any>(path, "GET");
    }
}
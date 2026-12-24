import { Dispatcher } from './dispatcher.js';
import type { NodeId, JobId, IDispatcherAbstraction } from '../types.js';

export class LocalDispatcherAbstraction implements IDispatcherAbstraction {
    constructor(private readonly _dispatcher: Dispatcher) {
    }
    async enable() {
        this._dispatcher.enabled = true;
        return this._dispatcher.enabled;
    }
    async disable() {
        this._dispatcher.enabled = false;
        return this._dispatcher.enabled;
    }
    async isEnabled() {
        return this._dispatcher.enabled;
    }
    async closeQueue() {
        this._dispatcher.closeQueue();
        return this._dispatcher.queueClosed;
    }
    async openQueue() {
        this._dispatcher.openQueue();
        return this._dispatcher.queueClosed;
    }
    async isQueueClosed() {
        return this._dispatcher.queueClosed;
    }
    async queueJSON() {
        return this._dispatcher.queueJSON;
    }
    async nodesTrackerJSON() {
        return this._dispatcher.nodesTrackerJSON;
    }
    async nodeHealth(nodeId: NodeId) {
        const node = this._dispatcher.node(nodeId);
        if (!node) {
            return null;
        } else {
            return await node.getHealth();
        }
    }
    async nodeJSON(nodeId: NodeId) {
        const node = this._dispatcher.node(nodeId);
        if (!node) {
            return null;
        } else {
            return node.toJSON();
        }
    }
    async setNodesEnabled(nodeIds: NodeId[] | null, enabled: boolean) {
        this._dispatcher.setNodesEnabled(nodeIds, enabled);
    }
    async queueJob(jobId: JobId, numTasks: number){
        this._dispatcher.queueJob(jobId, numTasks);
    }
    async killJob(jobId: JobId) {
        await this._dispatcher.killJob(jobId);
    }
    async toJSON(): Promise<any> {
        return this._dispatcher.toJSON();
    }
}
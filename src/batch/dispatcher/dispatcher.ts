import { EventEmitter } from 'node:events';
import { ConnectionManager } from '../../sse-request/connection-manager.js';
import { Queue} from './queue.js';
import { Node, NodesTracker } from './nodes.js'
import { DispatchSession, DispatchResultRow, DispatchSessionId } from './dispatch-session.js';
import type {
    JobId,
    NodeIdentifyInfo,
    NodeId,
    TaskItem,
    DispatcherState,
    DispatcherStates,
    DispatcherJSON,
    QueueJSON,
    NodesTrackerJSON,
    JobKillStatRow,
    TaskFinishedMsgPayload
} from '../types.js';
import { NodesJobKiller } from './nodes-job-killer.js';
import {Pooling} from "../../pooling.js";

export interface DispatcherEvents {
    "change": () => void;
    "state-change": (oldState: DispatcherState, newState: DispatcherState) => void;
    "queue-change": () => void;
    "queue-empty": () => void;
    "nodes-tracker-change": () => void;   
    "job-killer-change": () => void;
    "node-added": (node: Node) => void;
    "node-removed": (node: Node) => void;
    "task-finished-on-node": (node: Node, payload: TaskFinishedMsgPayload) => void;
    "killing-job": (jobId: JobId) => void;
    "job-killed": (jobId: JobId) => void;
    "job-kill-retry": (jobId: JobId, retryIndex: number, numProcessKilled: number) => void;
    "job-kill-error": (jobId: JobId, error: unknown) => void;
    "enabled": () => void;
    "disabled": () => void;
    "dispatching": (sessionId: string) => void;
    "dispatch-completed": (dispatchSession: DispatchSession) => void;
    "node-to-be-dispatched-one-task": (nodeId: NodeId, taskItem: TaskItem, sessionId: DispatchSessionId) => void;
    "one-task-dispatched": (resultRow: DispatchResultRow, sessionId: DispatchSessionId) => void;
    "started": () => void;
    "stopping": () => void;
    "stopped": () => void;
}

export class Dispatcher extends EventEmitter {
    private _state: DispatcherState = "stopped";
    private _enabled: boolean = true;
    private _queue: Queue = new Queue();
    private _nodesTracker: NodesTracker = new NodesTracker();
    private _currentDispatchSession: DispatchSession | null = null;
    private _nodesJobKiller: NodesJobKiller;
    private _nodesSystemLoadPooling: Pooling<void>;
    constructor(
        connectionManager: ConnectionManager,
        jobKillRetries: number = 2,
        jobKillTryIntervalMS: number = 2000,
        nodesSystemLoadPoolingIntervalMS: number = 30000
    ) {
        super();
        connectionManager.on("connected", async (connection) => {
            try {
                const nodeId = connection.connId;
                const result = await connection.request<NodeIdentifyInfo>("/identify", "GET");  // ask the node to identify itself
                const {sessionId, hostname, allocatedTaskSlots, currentLoading} = result;
                const node = new Node(connection, nodeId, sessionId, hostname, allocatedTaskSlots, currentLoading);
                this._nodesTracker.addNode(node);
            } catch (err) {}
        }).on("disconnected", (connection) => {
            const nodeId = connection.connId;
            this._nodesTracker.removeNode(nodeId);
        });
        this._queue.on("tasks-queued", () => {
            this.dispatchTasksIfNecessary();
        }).on("change", () => {
            this.safeEmit('queue-change');
        }).on("empty", () => {
            this.safeEmit("queue-empty");
        });
        this._nodesTracker.on("task-slots-change", () => {
            this.dispatchTasksIfNecessary();
        }).on("change", () => {
            this.safeEmit("nodes-tracker-change");
        }).on("node-added", (node) => {
            this.safeEmit("node-added", node);
        }).on("node-removed", (node) => {
            this.safeEmit("node-removed", node);
        }).on("task-finished-on-node", (node, payload) => {
            this.safeEmit("task-finished-on-node", node, payload);
        });
        this.on("enabled", () => {
            this.dispatchTasksIfNecessary();
        }).on("dispatch-completed", () => {
            this.dispatchTasksIfNecessary();
        });
        const jobKiller = new NodesJobKiller(this._nodesTracker, jobKillRetries, jobKillTryIntervalMS);
        jobKiller.on("change", () => {
            this.safeEmit("job-killer-change");
        }).on("killing", (jobId: JobId) => {
            this.safeEmit("killing-job", jobId);
        }).on("killed", (jobId: JobId) => {
            this.safeEmit("job-killed", jobId);
        }).on("kill-retry", (jobId: JobId, retryIndex: number, numProcessKilled: number) => {
            this.safeEmit("job-kill-retry", jobId, retryIndex, numProcessKilled);
        }).on("kill-error", (jobId: JobId, error: unknown) => {
            this.safeEmit("job-kill-error", jobId, error);
        });
        this._nodesJobKiller = jobKiller;
        this._nodesSystemLoadPooling = new Pooling<void>(async () => {
            await this._nodesTracker.updateNodesSystemLoading();
        }, nodesSystemLoadPoolingIntervalMS);
    }
    get state(): DispatcherState {
        return this._state;
    }
    private set state(newState: DispatcherState) {
        const oldState = this._state;
        if (oldState !== newState) {
            this._state = newState;
            if (newState == "started") {
                this.safeEmit('started');
            } else if (newState == "stopping") {
                this.safeEmit('stopping');
            } else if (newState == "stopped") {
                this.safeEmit('stopped');
            }
            this.safeEmit('state-change', oldState, newState);
            this.safeEmit('change');
        }
    }
    get enabled(): boolean {
        return this._enabled;
    }
    set enabled(value: boolean) {
        if (this._enabled !== value) {
            this._enabled = value;
            if (this._enabled) {
                this.safeEmit('enabled');
            } else {
                this.safeEmit('disabled');
            }
            this.safeEmit('change');
        }
    }
    get dispatching(): boolean {
        return (this._currentDispatchSession !== null);
    }
    get idle(): boolean {
        return (this._currentDispatchSession === null);
    }
    // await for the dispatcher becomes idle (no current dispatch session)
    async forIdle() {
        if (this._currentDispatchSession !== null) {    // currenly dispatching tasks
            const dispatchSession = this._currentDispatchSession;
            await new Promise<void>((resolve) => {
                dispatchSession.once("session-completed", () => resolve());
            });
        }
    }
    private set currentDispatchingSession(session: DispatchSession | null) {
        if (this._currentDispatchSession == null && session !== null) { // Idle -> Dispatching
            this._currentDispatchSession = session;
            this.safeEmit('dispatching', session.sessionId);
            this.safeEmit('change');
        } else if (this._currentDispatchSession !== null && session === null) { // Dispatching -> Idle
            const oldSession = this._currentDispatchSession;
            this._currentDispatchSession = null;
            this.safeEmit('dispatch-completed', oldSession);
            this.safeEmit('change');
        }
    }
    private async dispatchTasksIfNecessary() {
        if (this._enabled && !this.dispatching && !this._queue.isEmpty) {
            const usableTaskSlots = this._nodesTracker.usableTaskSlots;
            if (usableTaskSlots.length > 0) {
                const tasks = this._queue.dequeueTasks(usableTaskSlots.length);
                const dispatchSession = new DispatchSession(this._nodesTracker);
                this.currentDispatchingSession = dispatchSession;   // mark the start of a dispatch session
                const nodeToBeDispatchedOneTaskListener = (nodeId: NodeId, taskItem: TaskItem, sessionId: DispatchSessionId) => {
                    this.safeEmit("node-to-be-dispatched-one-task", nodeId, taskItem, sessionId);
                };
                const oneTaskDispatchedListener = (row: DispatchResultRow, sessionId: DispatchSessionId) => {
                    this.safeEmit("one-task-dispatched", row, sessionId);
                };
                dispatchSession.once("task-slots-usage-assignment", (taskSlotsUsage) => {
                    this._nodesTracker.increaseTaskSlotsUsageOnNodes(taskSlotsUsage); // increase task slots usage on nodes based on the dispatch assignments by assuming every task dispatch to the node is successful.
                })
                .on("node-to-be-dispatched-one-task", nodeToBeDispatchedOneTaskListener)
                .on("one-task-dispatched", oneTaskDispatchedListener)
                ;
                const errors = await dispatchSession.dispatch(usableTaskSlots, tasks);
                dispatchSession.off("node-to-be-dispatched-one-task", nodeToBeDispatchedOneTaskListener);
                dispatchSession.off("one-task-dispatched", oneTaskDispatchedListener);
                this._nodesTracker.decreaseTaskSlotsUsageOnNodes(errors);  // for nodes where task dispatch failed, decrease/release the task slots usage accordingly
                this.currentDispatchingSession = null;   // mark the end of a dispatch session
            }
        }
    }
    closeQueue() {
        this._queue.closed = true;
    }
    openQueue() {
        this._queue.closed = false;
    }
    get queueClosed(): boolean {
        return this._queue.closed;
    }
    get queueEmpty(): boolean {
        return this._queue.isEmpty;
    }
    queueJob(jobId: JobId, numTasks: number) {
        if (this.state == "started") {
            this._queue.queueJob(jobId, numTasks);
        } else {
            throw new Error(`Cannot queue job "${jobId}" because dispatcher is not started.`);
        }
    }
    node(nodeId: NodeId) : Node | undefined {
        return this._nodesTracker.node(nodeId);
    }
    setNodesEnabled(nodeIds: NodeId[] | null, enabled: boolean) {
        this._nodesTracker.setNodesEnabled(nodeIds, enabled);
    }
    get numNodes(): number {
        return this._nodesTracker.numNodes;
    }
    get numUsableTaskSlots(): number {
        return this._nodesTracker.numUsableTaskSlots;
    }
    // return the list of dismountable candidate nodes at the moment
    get dismountableCandidateNodes(): NodeId[] {
        return this._nodesTracker.dismountableCandidateNodes;
    }
    // prepare the candidate nodes for dismounting
    // returns the list of candidate node IDs that were successfully prepared for dismounting
    async prepareNodesForDismounting(candidateNodeIds: NodeId[]) {
        return await this._nodesTracker.prepareNodesForDismounting(candidateNodeIds);
    }
    async killJob(jobId: JobId) {
        if (this.state == "started") {
            this._queue.removeJob(jobId);    // remove the job tasks from the dispatch queue
            await this._nodesJobKiller.killJob(jobId);   // kill the job on the nodes
        } else {
            throw new Error(`Cannot kill job "${jobId}" because dispatcher is not started.`);
        }
    }
    get isKillingJob(): boolean {
        return this._nodesJobKiller.killing;
    }
    get killingJobId(): JobId | null {
        return this._nodesJobKiller.killingJobId;
    }
    start() {
        if (this.state == "stopped") {
            this._nodesSystemLoadPooling.start();
            this._nodesJobKiller.start();
            this.state = "started";
        }
    }
    async stop() {
        if (this.state == "started") {
            this.state = "stopping";
            this._queue.clear();    // clear the tasks queue
            await this._queue.forEmpty();   // wait for the queue to become empty
            await this.forIdle();   // wait for any dispatch session to end
            await this._nodesSystemLoadPooling.stop();  // stop the system load pooling
            await this._nodesJobKiller.stop();  // stop the job killer
            this.state = "stopped";
        }
    }
    get states(): DispatcherStates {
        return {
            state: this._state,
            enabled: this._enabled,
            dispatching: this.dispatching
        };
    }
    get queueJSON(): QueueJSON {
        return this._queue.toJSON();
    }
    get nodesTrackerJSON(): NodesTrackerJSON {
        return this._nodesTracker.toJSON();
    }
    get jobKillerJSON(): JobKillStatRow[] {
        return this._nodesJobKiller.toJSON();
    }
    toJSON(): DispatcherJSON {
        return {
            states: this.states,
            queue: this.queueJSON,
            nodes: this.nodesTrackerJSON,
            jobsKillStats: this.jobKillerJSON
        };
    }
    on<K extends keyof DispatcherEvents>(
        event: K,
        listener: DispatcherEvents[K]
    ): this {
        return super.on(event, listener);
    }
    off<K extends keyof DispatcherEvents>(
        event: K, listener: DispatcherEvents[K]
    ): this {
        return super.off(event, listener);
    }
    emit<K extends keyof DispatcherEvents>(
        event: K,
        ...args: Parameters<DispatcherEvents[K]>
    ): boolean {
        return super.emit(event, ...args);
    }
    once<U extends keyof DispatcherEvents>(
        event: U, listener: DispatcherEvents[U]
    ): this {
        return super.once(event, listener);
    }
    private safeEmit<U extends keyof DispatcherEvents>(
        event: U, ...args: Parameters<DispatcherEvents[U]>
    ): void {
        try {
            this.emit(event, ...args);
        } catch (err) {
            console.error(`Dispatcher "${event}" listener threw:`, err);
        }
    }
}
import type { GenericUser } from "../types.js";

export type JobId = string;
export type TaskIndex = number;
export type TaskItem = { j: JobId; t: TaskIndex };
export type TaskItems = TaskItem[];
export type NodeId = string;
export type NodeName = string;
export type GUID = string;
export type NodeSessionId = GUID;
export type TaskSlots = NodeId[];
export type PID = number;
export type TaskSlotsUsageByNode = {[nodeId: NodeId]: number};

export type TaskLauncherClientInfo = {
    state: string;
    connId: string | null;
    isReady: boolean;
}

export interface TaskUtilizationInfo {
    allocatedTaskSlots: number;
    usedTaskSlots: number;
    utilizationPercent: number;
}

export interface CPUUsageInfo {
    cpus: number;
    usagePercent?: number | null;   
}

export interface MemoryInfo {
    totalMem: number;
    freeMem: number;
    usedMem: number;
    usagePercent?: number | null;
}

export interface ProcessInfo {
    rss: number;
    heapTotal: number;
    heapUsed: number;
    heapUsagePercent?: number | null;
}

export interface DiskInfo {
    totalSpace: number;
    freeSpace: number;
    usedSpace: number;
    availableSpace: number;
    usagePercent?: number | null;
}

export interface NetworkInterface {
    name: string;
    family: string;
    address: string;
}

export interface NodeHealthInfo {
    hostname: string;
    sessionId: NodeSessionId;
    username: string;
    client: TaskLauncherClientInfo;
    taskUtilization: TaskUtilizationInfo;
    cpu: CPUUsageInfo;
    memory: MemoryInfo;
    process: ProcessInfo;
    disk?: DiskInfo;
    interfaces: NetworkInterface[];
}

export type NodeLoadingScore = number;   // 1-100, higher means more loaded
export type SystemLoadStatus = 'normal' | 'high' | 'critical';

export interface SystemLoadingInfo {
    cpuUsagePercent: number;
    memUsagePercent: number;
    loadingScore: NodeLoadingScore;   // 1-100, higher means more loaded
    loadStatus: SystemLoadStatus;
}

export interface NodeIdentifyInfo {
    sessionId: NodeSessionId;
    hostname: NodeName;
    allocatedTaskSlots: number;  // total number of task slots available on this node (> 0)
    currentLoading: SystemLoadingInfo;
}

export interface NodeInfoRow {
    id: NodeId;
    sessionId: NodeSessionId;
    hostname: NodeName;
    remoteSocketAddress: string;
    enabled: boolean;
    allocatedTaskSlots: number;
    numUsedTaskSlots: number;
    numUsableTaskSlots: number;
    utilization: string;
    idle: boolean;
    lastIdleTime: number | null;
    dismounting: boolean;
    cpuUsagePercent: number;
    memUsagePercent: number;
    loadingScore: number;
    loadStatus: SystemLoadStatus;
}

export type TaskLauncherAckError
= 'fail-to-get-task-exec-params'
| 'job-abortion-detected'
| 'bad-task-exec-params'
| 'fail-to-launch-task'
| 'unknown-error'
;

export interface TaskLaunchSuccessPayload {
    pid: PID;
}

export interface TaskLaunchErrorPayload {
    message: TaskLauncherAckError;
    cause?: string | null;
}

export interface INodeTaskDispatcher {
    dispatchTaskToNode(nodeId: NodeId, taskItem: TaskItem): Promise<PID>;
}

export type NodeToDispatcherEventType = 'task-finished';

export interface TaskFinishedMsgPayload {
    j: JobId;
    t: TaskIndex;
    pid: PID;
    code: number;
}

export interface KillJobProcessesResult {
    numProcessesKilled: number;
}

export interface ISystemLoadingLogger {
    log(sessionId: NodeSessionId, hostname: NodeName, currentLoading: SystemLoadingInfo): Promise<void>
}

export type UserRole = "admin" | "user";
export type User = GenericUser<UserRole>;

export interface Task {
    cmd: string;
    tag?: string | null;
    envJSON?: string | null;
    stdin?: string | null;
}

export type JobStatus = 'SUBMITTED' | 'ABORTED' | 'FINISHED' | 'STARTED';

export interface Job {
    jobId: JobId;
    description: string | null;
    tag: string | null;
    userId: string;
    userName: string;
    submitTime: Date | string;
    status: JobStatus;
    numTasks: number;
    numTasksFinished: number;
    startTime: Date | string | null;
    finishTime: Date | string | null;
    durationSeconds: number | null;
    success: boolean | null;
    numTasksSuccess: number;
    finished: boolean | null;
    completePct: number | null;
    abortedById: string | null;
    abortedBy: string | null;
    abortTime: Date | string | null;
}

export interface QueueJSON {
    closed: boolean;
    numJobs: number;
    numTasks: number;
    jobs: { jobId: JobId; numTasks: number }[];
}

export interface NodesTrackerJSON {
    numNodes: number;
    numAvailableTaskSlots: number;
    numUsedTaskSlots: number;
    allocatedTaskSlots: number;
    numUsableTaskSlots: number;
    utilizationPercent: number | null;
    utilization: string;
    nodes: NodeInfoRow[];
}

export type JobKillState = "queued" | "killing";

export interface JobKillStatRow {
    jobId: JobId;
    state: JobKillState;
}

export type DispatcherState = "started" | "stopping" | "stopped";

export interface DispatcherStates {
    state: DispatcherState;
    enabled: boolean;
    dispatching: boolean;
}

export interface DispatcherJSON {
    states: DispatcherStates;
    queue: QueueJSON;
    nodes: NodesTrackerJSON;
    jobsKillStats: JobKillStatRow[];
}

export interface IDispatcherAbstraction {
    enable(): Promise<boolean>; // enable the dispatcher
    disable(): Promise<boolean>; // disable the dispatcher
    isEnabled(): Promise<boolean>; // return whether the dispatcher is enabled
    closeQueue(): Promise<boolean>; // close the dispatcher's queue
    openQueue(): Promise<boolean>; // open the dispatcher's queue
    isQueueClosed(): Promise<boolean>; // return whether the dispatcher's queue is closed
    queueJSON(): Promise<QueueJSON>; // return the JSON representation of the dispatcher's queue
    nodesTrackerJSON(): Promise<NodesTrackerJSON>; // return the JSON representation of the nodes tracker
    nodeHealth(nodeId: NodeId): Promise<NodeHealthInfo | null>; // return the health information of the specified node
    nodeJSON(nodeId: NodeId): Promise<NodeInfoRow | null>; // return the JSON representation of the specified node
    setNodesEnabled(nodeIds: NodeId[] | null, enabled: boolean): Promise<void>; // enable or disable multiple nodes by their IDs, or all nodes if nodeIds is null or empty
    toJSON(): Promise<DispatcherJSON>; // return the JSON representation of the dispatcher
    queueJob(jobId: JobId, numTasks: number): Promise<void>; // queue a job with the given number of tasks
    killJob(jobId: JobId): Promise<void>; // kill the specified job
}

export interface IDispatcherAbstractionForController {
    isQueueClosed(): Promise<boolean>; // return whether the dispatcher's queue is closed
    queueJob(jobId: JobId, numTasks: number): Promise<void>; // queue a job with the given number of tasks
    killJob(jobId: JobId): Promise<void>; // kill the specified job
}

export type Authorization = string;

export interface IAuthorizationToUserLookup {
    lookupForUser(authorization: Authorization): Promise<User>; // translate the given authorization to a User object
}

export interface QueueJobParams {
    numTasks: number;
}

export type SelfFetchFunction = (path: string, init?: RequestInit) => Promise<globalThis.Response>;

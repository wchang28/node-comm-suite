import {SystemLoadingMonitorConfig, WebServerConfig} from "../configs.js";
import {DBConfig} from "../../db-types.js";

export interface DispatcherConfig {
    sseUrl: string;
    bearerToken?: string | null;
}

export interface TaskSlotsConfig {
    reservedCPUs?: number | null;
    allocatedTaskSlots?: number | null;
}

export interface HostConfig {
    mainDiskDrivePath?: string | null;
}

export interface AppConfig {
    dbConfig: DBConfig;
    dispatcherConfig?: DispatcherConfig;
    taskSlotConfig?: TaskSlotsConfig;
    webServerConfig?: WebServerConfig;
    hostConfig?: HostConfig;
    systemLoadingMonitorConfig?: SystemLoadingMonitorConfig;
}

export { SystemLoadingMonitorConfig, WebServerConfig };
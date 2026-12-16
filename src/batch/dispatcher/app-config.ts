import type { DBConfig } from "../../db-types.js";
import type { WebServerConfig } from "../configs.js";

export interface AuthConfig {
    userLookupUrn: string;  // URN for looking up users based on authorization information
}

export interface RequestConnectionConfig {
    pingIntervalMS?: number | null; // Interval for sending ping message in milliseconds
    requestTimeoutMS?: number | null; // Timeout for requests in milliseconds
}

export interface JobKillConfig {
    retries?: number | null;    // Number of times to retry killing a job
    tryIntervalMS?: number | null; // Interval between retry attempts in milliseconds
}

export interface MostRecentJobsConfig {
    limit?: number | null; // Maximum number of most recent jobs to keep track of
    poolingIntervalMS?: number | null; // Interval for pooling most recent jobs in milliseconds
}

export interface DispatchMonitorConfig {
    throttleIntervalMS?: number | null; // Throttle interval for dispatch monitor in milliseconds
}

export interface NodesSystemLoadConfig {
    poolingIntervalMS?: number | null; // Interval for pooling nodes system load in milliseconds
}

// Application configuration interface
export interface AppConfig {
    dbConfig: DBConfig;
    authConfig: AuthConfig;
    requestConnectionConfig?: RequestConnectionConfig;
    jobKillConfig?: JobKillConfig;
    mostRecentJobsConfig?: MostRecentJobsConfig;
    dispatchMonitorConfig?: DispatchMonitorConfig;
    nodesSystemLoadConfig?: NodesSystemLoadConfig;
    webServerConfig?: WebServerConfig;
}

export { WebServerConfig, DBConfig };
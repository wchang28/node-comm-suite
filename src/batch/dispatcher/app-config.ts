import { DBConfig } from "../../db-types.js";
import { WebServerConfig } from "../configs.js";

export interface AuthConfig {
    userLookupUrn: string;
}

export interface JobKillConfig {
    retries?: number | null;
    tryIntervalMS?: number | null;
}

export interface MostRecentJobsConfig {
    limit?: number | null;
    poolingIntervalMS?: number | null;
}

export interface AppConfig {
    dbConfig: DBConfig;
    authConfig: AuthConfig;
    jobKillConfig?: JobKillConfig;
    mostRecentJobsConfig?: MostRecentJobsConfig;
    webServerConfig?: WebServerConfig;
}

export { WebServerConfig, DBConfig };
import type { AuthConfig, WebServerConfig } from "../configs.js";

export type UserTokenForwardMethod = "user-json-encoded-in-bearer-token" | "pass-through";

export interface UserTokenForwardConfig {
    forwardMethod: UserTokenForwardMethod;
}

export interface JobConfig {
    mostRecentJobsLimit: number;
    maxTasksPerPage: number;
}

export interface AppConfig {
    authConfig: AuthConfig;
    userTokenForwardConfig?: UserTokenForwardConfig;
    jobConfig?: JobConfig;
    internalSystemsBearerToken?: string | null;  // Bearer token for internal systems (task launcher, auto scaler) use
    webServerConfig?: WebServerConfig;
}

export type { AuthConfig, WebServerConfig };
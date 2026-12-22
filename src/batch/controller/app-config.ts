import type { AuthConfig, WebServerConfig } from "../configs.js";

export type UserTokenForwardMethod = "user-json-encoded-in-bearer-token" | "pass-through";

export interface UserTokenForwardConfig {
    forwardMethod: UserTokenForwardMethod;
}

export interface MostRecentJobsConfig {
    limit: number;
}

export interface AppConfig {
    authConfig: AuthConfig;
    userTokenForwardConfig?: UserTokenForwardConfig;
    mostRecentJobsConfig?: MostRecentJobsConfig;
    webServerConfig?: WebServerConfig;
}

export type { AuthConfig, WebServerConfig };
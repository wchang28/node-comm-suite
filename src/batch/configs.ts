import { type WebServerConfig } from "../config.js";

export interface AuthConfig {
    userLookupUrn: string;  // URN for looking up users based on authorization information
}

export interface SystemLoadingMonitorConfig {
    url: string;
    bearerToken?: string | null;
    poolingIntervalMS?: number | null;
}

export type {WebServerConfig};

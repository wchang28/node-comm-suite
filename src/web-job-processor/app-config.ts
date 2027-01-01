import type { WebServerConfig } from "../config.js";

export interface WebJobStorageConfig {
    rootFolder: string;
}

export interface FetchRelayConfig {
    baseUrl: string;
    bearerToken?: string | null;
}

export interface AppConfig {
    webJobStorageConfig: WebJobStorageConfig;
    queueName: string;
    fetchRelayConfig?: FetchRelayConfig;
    webServerConfig?: WebServerConfig;
}

export {type WebServerConfig};
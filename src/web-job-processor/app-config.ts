import type { WebServerConfig } from "../config.js";

export interface WebJobStorageConfig {
    rootFolder: string;
}

export interface FetchRepayConfig {
    baseUrl: string;
    bearerToken?: string | null;
}

export interface AppConfig {
    webJobStorageConfig: WebJobStorageConfig;
    queueName: string;
    fetchRepayConfig?: FetchRepayConfig;
    webServerConfig?: WebServerConfig;
}

export {type WebServerConfig};
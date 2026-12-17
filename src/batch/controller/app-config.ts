import type { AuthConfig, WebServerConfig } from "../configs.js";

export interface AppConfig {
    authConfig: AuthConfig;
    webServerConfig: WebServerConfig;
}

export type { WebServerConfig };
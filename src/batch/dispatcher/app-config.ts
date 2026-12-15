import { DBConfig } from "../../db-types.js";
import { WebServerConfig } from "../configs.js";

export interface AuthConfig {
    userLookupUrn: string;
}

export interface AppConfig {
    dbConfig: DBConfig;
    authConfig: AuthConfig;
    webServerConfig?: WebServerConfig;
}

export { WebServerConfig, DBConfig };
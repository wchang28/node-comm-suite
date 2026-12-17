export interface WebServerConfig {
    listenPort?: number | null;
    listenHost?: string | null;
}

export interface AuthConfig {
    userLookupUrn: string;  // URN for looking up users based on authorization information
}

export interface SystemLoadingMonitorConfig {
    url: string;
    bearerToken?: string | null;
    poolingIntervalMS?: number | null;
}

export interface WebServerConfig {
    listenPort?: number | null;
    listenHost?: string | null;
}

export interface SystemLoadingMonitorConfig {
    url: string;
    bearerToken?: string | null;
    poolingIntervalMS?: number | null;
}

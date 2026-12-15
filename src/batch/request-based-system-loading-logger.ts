import {
    ISystemLoadingLogger,
    NodeSessionId,
    NodeName,
    SystemLoadingInfo,
} from "./types.js";

export class RequestBasedSystemLoadingLogger implements ISystemLoadingLogger {
    constructor(private readonly _url: string, private readonly _bearerToken: string | null) {
    }
    async log(sessionId: NodeSessionId, hostname: NodeName, currentLoading: SystemLoadingInfo) {
        // TODO: Implement the logic to send the system loading info to the server using this._url
        await Promise.resolve();
    }
}
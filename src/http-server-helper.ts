import http from 'node:http';

// Helper class for managing HTTP server instances, including disabling built-in timeouts and graceful shutdown
export class HTTPServerHelper {
    constructor(private server: http.Server) {}
    // Disable all built-in Node.js HTTP timeouts for the server instance
    disableAllBuiltinTimeouts() {
        this.server.timeout = 0;
        this.server.keepAliveTimeout = 0;
        this.server.requestTimeout = 0;
        this.server.headersTimeout = 0;
    }
    // Gracefully close the server by first closing all existing connections and then closing the server itself
    close(): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            this.server.closeAllConnections();
            this.server.close((err) => {
                if (err) {
                    reject(err);
                } else {
                    resolve();
                }
            });
        });
    }
}
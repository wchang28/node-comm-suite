import express, { Request, Response} from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {HTTPServerHelper} from "../http-server-helper.js";
import {gracefulAppShutdownHandler} from "../app-shutdown.js";
import { MSEntraIdTokenGrant } from "../ms-entra-id-token-grant.js";

// environment variables and configuration:
// PORT: port number for the server to listen on (default to 8080)
// LISTEN_HOST: host address for the server to listen on (default to '0.0.0.0')
// TENANT_ID: Azure tenant ID (required)
// AZ_CLI_REDIREDT_URI: redirect_uri for the Azure CLI OAuth flow (required)
const PORT: number = (process.env.PORT ? parseInt(process.env.PORT) : 8080);
const LISTEN_HOST: string = process.env.LISTEN_HOST || '0.0.0.0';
const TENANT_ID: string = process.env.TENANT_ID || '';
const AZ_CLI_REDIREDT_URI: string = process.env.AZ_CLI_REDIREDT_URI || 'http://localhost:8080';

if (!TENANT_ID) {
    console.error("TENANT_ID environment variable is not set");
    process.exit(1);
}
if (!AZ_CLI_REDIREDT_URI) {
    console.error("AZ_CLI_REDIREDT_URI environment variable is not set");
    process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(helmet());
app.use(morgan('combined'));

app.use((req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
});

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
    res.json({
        status: 'ok',
    });
});

const azCliClientID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";   // Azure CLI client ID
const msEntraIdOAuth2v2BaseUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0`;
const msEntraIdTokenGrantEndpoint = `${msEntraIdOAuth2v2BaseUrl}/token`;
const tokenGrant = new MSEntraIdTokenGrant(msEntraIdTokenGrantEndpoint, azCliClientID);

let azManagementAccess: { accessToken: string, refreshToken: string } | null = null;   // POWERFUL Multi-Resource Refresh Token (MRRT)

app.get("/incoming-auth-code", async (req: Request, res: Response) => {
    const code = req.query.code as string;
    if (!code) {
        console.error(`[${new Date().toISOString()}] No auth code received`);
        res.status(400).json({
            message: 'No auth code received'
        });
    } else {
        console.log(`[${new Date().toISOString()}] Received incoming auth code: ${code}`);
        azManagementAccess = await tokenGrant.getAccessFromAuthCode(code, AZ_CLI_REDIREDT_URI);
        res.json({
            code: code,
            azManagementAccess
        });
    }
});

const server = app.listen(PORT, LISTEN_HOST, (err?: Error) => {
    if (err) {
        console.error(`[${new Date().toISOString()}] Failed to start server:`, err);
        console.log(`[${new Date().toISOString()}] App exiting with code 1`);
        process.exit(1);
    }
    console.log(`[${new Date().toISOString()}] Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`[${new Date().toISOString()}] Health check: http://${LISTEN_HOST}:${PORT}/health`);
});
const httpServer = new HTTPServerHelper(server);

const shutdownTimeoutMS = 10_000;
const shutdownProc = () => httpServer.close();
gracefulAppShutdownHandler(
    shutdownProc,
    shutdownTimeoutMS
).on("signal-received", (signal) => {
    console.log(`[${new Date().toISOString()}] Signal received: ${signal}`);
}).on("shutdown-sequence-started", () => {
    console.log(`[${new Date().toISOString()}] Shutdown sequence started`);
}).on("successful-shutdown", () => {
    console.log(`[${new Date().toISOString()}] App successful shutdown`);
}).on("error-shutdown", (error) => {
    console.error(`[${new Date().toISOString()}] Error during shutdown:`, error);
}).on("shutdown-timeout", (shutdownTimeoutMS) => {
    console.error(`[${new Date().toISOString()}] Shutdown timed out after ${shutdownTimeoutMS}ms`);
}).on("app-exit", (code) => {
    console.log(`[${new Date().toISOString()}] App exiting with code ${code}`);
}).on("already-shutting-down", () => {
    console.log(`[${new Date().toISOString()}] Already shutting down`);
});

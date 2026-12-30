import express, { Request, Response} from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {HTTPServerHelper} from "../http-server-helper.js";
import {gracefulAppShutdownHandler} from "../app-shutdown.js";
import { MSEntraIdTokenGrant, type TokenGrantReturn } from '../ms-entra-id/token-grant.js';

// environment variables and configuration:
// PORT: port number for the server to listen on (default to 8080)
// LISTEN_HOST: host address for the server to listen on (default to '0.0.0.0')
// EXTERNAL_PORT: external port for the server (optional, default to the same as PORT)
// TENANT_ID: Azure tenant ID (required)
// SIGN_IN_AS: account to sign in as (required)
// TOKEN_CACHE_URL: url for the token cache server (required)

const PORT: number = (process.env.PORT ? parseInt(process.env.PORT) : 8080);
const LISTEN_HOST: string = process.env.LISTEN_HOST || '0.0.0.0';
const TENANT_ID: string = process.env.TENANT_ID || '';
const TOKEN_CACHE_URL: string = process.env.TOKEN_CACHE_URL || '';
const SIGN_IN_AS: string = process.env.SIGN_IN_AS || '';
const EXTERNAL_PORT: number = (process.env.EXTERNAL_PORT ? parseInt(process.env.EXTERNAL_PORT) : PORT);

if (!TENANT_ID) {
    console.error("TENANT_ID environment variable is not set");
    process.exit(1);
}

if (!SIGN_IN_AS) {
    console.error("SIGN_IN_AS environment variable is not set");
    process.exit(1);
}

if (!TOKEN_CACHE_URL) {
    console.error("TOKEN_CACHE_URL environment variable is not set");
    process.exit(1);
}

const azCliClientID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";   // Azure CLI client ID
const msEntraIdOAuth2v2BaseUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0`;
const msEntraIdOAuth2v2AuthorizeEndpoint = `${msEntraIdOAuth2v2BaseUrl}/authorize`;
const msEntraIdTokenGrantEndpoint = `${msEntraIdOAuth2v2BaseUrl}/token`;
const tokenGrant = new MSEntraIdTokenGrant(msEntraIdTokenGrantEndpoint, azCliClientID);
const redirect_uri = `http://localhost:${EXTERNAL_PORT}`;   // redirect URI for the Azure CLI OAuth flow
const resource = 'https://management.azure.com/.default';
const scope = `openid profile email offline_access ${resource}`;

function getSignInUrl(prompt: 'login' | 'select_account' = 'login'): string {
    const params = new URLSearchParams({
        client_id: azCliClientID,
        response_type: 'code',
        redirect_uri,
        response_mode: 'query',
        scope,
        prompt: prompt || 'login'
    });
    return `${msEntraIdOAuth2v2AuthorizeEndpoint}?${params.toString()}`;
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

// code workflows redirect url traffic came in from the browser
// Redirect this traffic to the token cache URL
app.get("/", async (req: Request, res: Response, next) => {
    const code = req.query.code as string;
    if (!code) {
        console.error(`[${new Date().toISOString()}] No auth code received`);
        res.status(400).json({
            message: 'No auth code received'
        });
    } else {
        console.log(`[${new Date().toISOString()}] Received incoming auth code: ${code}`);
        let granted_access: TokenGrantReturn | null = null;
        let cache_ret: any = null;
        try {
            granted_access = await tokenGrant.getAccessFromAuthCode(code, redirect_uri);
            const response = await fetch(TOKEN_CACHE_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(granted_access)
            });
            try {
                cache_ret = await response.json();
                res.json({code, granted_access, cache_ret});
            } catch (err) {
                res.json({code, granted_access, cache_ret: null});
            }
        } catch (err) {
            console.error(`[${new Date().toISOString()}] Failed to post granted access to token cache:`, err);
            if (granted_access) {
                res.json({code, granted_access, cache_ret: null});
            } else {
                res.json({code, granted_access: null, cache_ret: null});
            }
        }
    }
});

app.get('/info', (req: Request, res: Response) => {
    res.json({
        description: `Impersonating Azure CLI (client_id=${azCliClientID}) to get the POWERFUL Multi-Resource Refresh Token (MRRT)`,
        login_hint: `In a browser, go to the URL pointed by the 'sign_in_url' field and sign in with the account ${SIGN_IN_AS}`,
        tenant_id: TENANT_ID,
        client_id: azCliClientID,
        redirect_uri,
        resource,
        scope,
        sign_in_url: getSignInUrl('login'),
        token_cache_url: TOKEN_CACHE_URL,
    });
});

const server = app.listen(PORT, LISTEN_HOST, (err?: Error) => {
    if (err) {
        console.error(`[${new Date().toISOString()}] Failed to start server:`, err);
        console.log(`[${new Date().toISOString()}] App exiting with code 1`);
        process.exit(1);
    }
    console.log(`[${new Date().toISOString()}] Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`[${new Date().toISOString()}] Health check: http://${LISTEN_HOST}:${PORT}/health`);
    console.log(`[${new Date().toISOString()}] Sign in Info URL: http://${LISTEN_HOST}:${PORT}/info`);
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
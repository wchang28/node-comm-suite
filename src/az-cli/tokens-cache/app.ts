import express, { Request, Response, NextFunction } from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import {HTTPServerHelper} from "../../http-server-helper.js";
import fs from 'node:fs';
import {gracefulAppShutdownHandler} from "../../app-shutdown.js";
import {az_cli_client_id} from '../utils.js';
import {OAuth2v2Endpoints} from '../../ms-entra-id/oauth2-endpoints.js';
import { MSEntraIdTokenGrant, type TokenGrantReturn } from '../../ms-entra-id/token-grant.js';
import { TokensCache, type ResourceDef } from './tokens-cache.js';
import {SequentialProcessor} from "../../sequential-processor.js";
import {Pooling} from "../../pooling.js";
import { router as cachedTokenRouter, extendsTokensCacheJSON } from './cached-token/index.js';
import { RequestGetSet } from './request-get-set.js';

// environment variables and configuration:
// PORT: port number for the server to listen on (default to 8080)
// LISTEN_HOST: host address for the server to listen on (default to '0.0.0.0')
// TENANT_ID: Azure tenant ID (required)
// RESOURCE_DEFS_JSON_FILE: resource definitions in JSON file (required)
const PORT: number = (process.env.PORT ? parseInt(process.env.PORT) : 8080);
const LISTEN_HOST: string = process.env.LISTEN_HOST || '0.0.0.0';
const TENANT_ID: string = process.env.TENANT_ID || '';
const RESOURCE_DEFS_JSON_FILE: string = process.env.RESOURCE_DEFS_JSON_FILE || 'resource-defs.json';

if (!TENANT_ID) {
    console.error("TENANT_ID environment variable is not set");
    process.exit(1);
}

if (!RESOURCE_DEFS_JSON_FILE) {
    console.error("RESOURCE_DEFS_JSON_FILE environment variable is not set");
    process.exit(1);
}

// open resource definitions JSON file
function loadResourceDefs(filePath: string): ResourceDef[] {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}
const resourceDefs = loadResourceDefs(RESOURCE_DEFS_JSON_FILE);
console.log("Loaded resource definitions:");
console.table(resourceDefs);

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

const oauth2Endpoints = new OAuth2v2Endpoints(TENANT_ID);
const {tokenGrantEndpoint} = oauth2Endpoints;
const tokenGrant = new MSEntraIdTokenGrant(tokenGrantEndpoint, az_cli_client_id);

const tokensCache = new TokensCache();  // tokens cache instance

app.use((req: Request, res: Response, next: NextFunction) => {
    new RequestGetSet(req).tokensCache = tokensCache;
    next();
});

const tokensRefreshProc = async () => {
    const mrrtRefreshToken = tokensCache.mrrtRefreshToken;
    if (mrrtRefreshToken) {
        const resourceDefs = tokensCache.resourceDefs;
        const promises = resourceDefs.map(async ({id, resource}) => {
            const access = await tokenGrant.getAccessFromRefreshToken(mrrtRefreshToken, resource);
            return {id, access};
        });
        const results = await Promise.all(promises);
        results.forEach(({id, access}) => {
            tokensCache.setResourceAccess(id, access);
        });
    }
};

const tokenRefreshProcessor = new SequentialProcessor<void, void>(tokensRefreshProc);
tokenRefreshProcessor.on("processed", () => {
    console.log(`[${new Date().toISOString()}] <<tokens-refresh-processed>>`);
}).on("process-error", (error) => {
    console.error(`[${new Date().toISOString()}] <<tokens-refresh-process-error>>:`, error);
}).start();

tokensCache.on("need-to-refresh-all-resource-accesses", () => {
    console.log(`[${new Date().toISOString()}] <<need-to-refresh-all-resource-accesses>>`);
    tokenRefreshProcessor.submit();
}).on("management-access-change", (access) => {
    console.log(`[${new Date().toISOString()}] <<management-access-change>>:`, access);
}).on("resource-defs-change", (defs) => {
    console.log(`[${new Date().toISOString()}] <<resource-defs-change>>:`, defs);
});

const POOLING_INTERVAL_MINUTES = 1; // Interval at which to check for token expiration and refresh access
const EXPIRATION_BUFFER_MINUTES = 10;   // Buffer time before token expiration to refresh access
const pooling = new Pooling<void>(async () => {
    const mrrtRefreshToken = tokensCache.mrrtRefreshToken;
    if (    mrrtRefreshToken
        &&  tokensCache.minResourceExpirationTime != null
        &&  Date.now() >= tokensCache.minResourceExpirationTime - EXPIRATION_BUFFER_MINUTES * 60 * 1000
    ) {
        console.log(`[${new Date().toISOString()}] <<refreshing>> Azure Resource Management access tokens...`);
        const access = await tokenGrant.getAccessFromRefreshToken(
            mrrtRefreshToken,
            tokensCache.management.resource
        );
        tokensCache.managementAccess = access;
        console.log(`[${new Date().toISOString()}] Azure Resource Management access tokens refreshed`);
    }
}, POOLING_INTERVAL_MINUTES * 60 * 1000);
pooling.on("calling-callback", () => {
    console.log(`[${new Date().toISOString()}] <<pinging-token-expiration>>: ${Date.now()}`);
}).start();

tokensCache.resourceDefs = resourceDefs;

// Endpoint to accept granted access
app.post("/accept-granted-access", express.json(), async (req: Request, res: Response) => {
    const access = req.body as TokenGrantReturn;
    tokensCache.managementAccess = access;
    // await for the token refresh processor to complete processing
    await new Promise<void>((resolve) => {
        tokenRefreshProcessor.once("processed", () => {
            resolve();
        });
    });
    res.json(extendsTokensCacheJSON(tokensCache));
});

const resourceRouter = express.Router();
app.use("/resource", resourceRouter);
resourceRouter.get("/", (req: Request, res: Response) => {
    res.json(tokensCache.resourceDefs);
});
resourceRouter.get("/reload", (req: Request, res: Response) => {
    const resourceDefs = loadResourceDefs(RESOURCE_DEFS_JSON_FILE);
    tokensCache.resourceDefs = resourceDefs;
    res.json(resourceDefs);
});

app.use("/cached-token", cachedTokenRouter);

const server = app.listen(PORT, LISTEN_HOST, (err?: Error) => {
    if (err) {
        console.error(`[${new Date().toISOString()}] Failed to start server:`, err);
        console.log(`[${new Date().toISOString()}] App exiting with code 1`);
        process.exit(1);
    }
    console.log(`[${new Date().toISOString()}] Server running on http://${LISTEN_HOST}:${PORT}`);
    console.log(`[${new Date().toISOString()}] Health check: http://${LISTEN_HOST}:${PORT}/health`);
    console.log(`[${new Date().toISOString()}] Accept granted access endpoint: http://${LISTEN_HOST}:${PORT}/accept-granted-access`);
});
const httpServer = new HTTPServerHelper(server);

const shutdownTimeoutMS = 10_000;
const shutdownProc = async () => {
    await Promise.all([
        httpServer.close(),
        tokenRefreshProcessor.stop(),
        pooling.stop()
    ]);
};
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

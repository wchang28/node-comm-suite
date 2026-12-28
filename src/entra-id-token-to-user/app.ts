import express, { Request, Response, NextFunction } from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import { loadStaticTokensDef } from './static-tokens.js';
import type {StaticTokensDef, StaticAccessToken, UserId, StaticTokenRow, User } from './types.js';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyOptions } from "jose";
import { type MsEntraIdJwtTokenClaim, MsEntraIdTokenClaims, getJWKSetUrl, getValidTokenIssuers } from '../jwt/ms-entra-id-jwt-token-claim.js';
import {error_message} from '../utils.js';
import {HTTPServerHelper} from "../http-server-helper.js";
import {gracefulAppShutdownHandler} from "../app-shutdown.js";

// environment variables and configuration:
// PORT: port number for the server to listen on (default to 8080)
// LISTEN_HOST: host address for the server to listen on (default to '0.0.0.0')
// TENANT_ID: Microsoft Entra ID tenant ID (required)
// EXPECTED_AUDIENCE: expected audience for the JWT token (aud claim) (optional)
// STATIC_TOKENS_JSON_FILE: path to the static tokens JSON file (optional)
// DEFAULT_USER_ROLE: default role to assign to users if not specified in the static tokens (optional)
// ADMIN_ACCESS_TOKEN: static Bearer token that grants admin access (required)

const PORT: number = (process.env.PORT ? parseInt(process.env.PORT) : 8080);
const LISTEN_HOST: string = process.env.LISTEN_HOST || '0.0.0.0';

const TENANT_ID = process.env.TENANT_ID || '';
if (!TENANT_ID) {
    console.error("TENANT_ID environment variable is not set");
    process.exit(1);
}

const ADMIN_ACCESS_TOKEN = process.env.ADMIN_ACCESS_TOKEN || "";
if (!ADMIN_ACCESS_TOKEN) {
    console.error("ADMIN_ACCESS_TOKEN environment variable is not set");
    process.exit(1);
}

const EXPECTED_AUDIENCE = process.env.EXPECTED_AUDIENCE || "";
const STATIC_TOKENS_JSON_FILE = process.env.STATIC_TOKENS_JSON_FILE || "static-tokens.json";
const DEFAULT_USER_ROLE = process.env.DEFAULT_USER_ROLE || "";

console.log(`TENANT_ID=${TENANT_ID}`);
console.log(`EXPECTED_AUDIENCE=${EXPECTED_AUDIENCE ? EXPECTED_AUDIENCE : '(not set)'}`);
console.log(`STATIC_TOKENS_JSON_FILE=${STATIC_TOKENS_JSON_FILE}`);
console.log(`DEFAULT_USER_ROLE=${DEFAULT_USER_ROLE ? DEFAULT_USER_ROLE : '(not set)'}`);

// Reload user static tokens from the JSON file and build lookup tables, throws no error if file is missing or invalid
function reloadUserStaticTokens() {
    let staticTokensDef: StaticTokensDef = [];
    const staticTokenLookup: Record<StaticAccessToken, StaticTokenRow> = {};
    const lookupByUserId: Record<UserId, StaticTokenRow> = {};
    try {
        if (STATIC_TOKENS_JSON_FILE) {
            staticTokensDef = loadStaticTokensDef(STATIC_TOKENS_JSON_FILE);
            staticTokensDef.forEach((row) => {
                staticTokenLookup[row.token] = row;
                lookupByUserId[row.userId] = row;
            });
        }
    } catch (err) {
        const message = `Failed to load static tokens from file ${STATIC_TOKENS_JSON_FILE}: ${error_message(err)}, assuming no static tokens are available`;
        console.error(message);
    }
    return { staticTokensDef, staticTokenLookup, lookupByUserId };
}

// load initial static tokens at startup
let { staticTokensDef, staticTokenLookup, lookupByUserId } = reloadUserStaticTokens();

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

const JWKS = createRemoteJWKSet(
    new URL(getJWKSetUrl(TENANT_ID))
);

async function verifyMSEntraIDJWTToken(token: string) {
    try {
        const verifyOptions: JWTVerifyOptions = {
            audience: EXPECTED_AUDIENCE ? EXPECTED_AUDIENCE : undefined,
            algorithms: ["RS256"],
            issuer: getValidTokenIssuers(TENANT_ID)
        };
        const { payload } = await jwtVerify<MsEntraIdJwtTokenClaim>(token, JWKS, verifyOptions);
        return payload;
    } catch (err) {
        throw new Error(`Invalid JWT token: ${error_message(err)}`);
    }
}

// Endpoint to get user information based on the provided token (static or Microsoft Entra ID JWT)
app.get("/user", async (req: Request, res: Response) => {
    try {
        const bearerToken = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice("Bearer ".length) : null;
        if (!bearerToken) {
            throw new Error("Unauthorized: Bearer token not provided");
        }
        if (staticTokenLookup[bearerToken] !== undefined) { // the bearer token is a static token found in the static tokens lookup
            console.log(`Received a static token`);
            const {userId, userName, roles} = staticTokenLookup[bearerToken];
            const userRoles = Array.isArray(roles) ? roles : [roles];
            if (userRoles.length === 0 && DEFAULT_USER_ROLE) {
                userRoles.push(DEFAULT_USER_ROLE);
            }
            const user: User = {
                id: userId,
                name: userName,
                roles: userRoles
            };
            res.json(user);
        } else {    // assume it is a Microsoft Entra ID issued JWT token
            const payload = await verifyMSEntraIDJWTToken(bearerToken);
            const claims = new MsEntraIdTokenClaims(payload);
            console.log(`Received a Microsoft Entra ID JWT token`);
            if (claims.isAppOnlyToken()) {
                throw new Error("Token for service principal is not allowed");
            }
            const userId = claims.getUserId();
            if (!userId) {
                throw new Error("User ID not found in token");
            }
            const userName = lookupByUserId[userId]?.userName ?? claims.getUserName();
            if (!userName) {
                throw new Error(`User name cannot be determined for user ID: ${userId}`);
            }
            const roles = lookupByUserId[userId]?.roles ?? claims.getRoles();
            const userRoles = Array.isArray(roles) ? roles : [roles];
            if (userRoles.length === 0 && DEFAULT_USER_ROLE) {
                userRoles.push(DEFAULT_USER_ROLE);
            }
            const user: User = {
                id: userId,
                name: userName!,
                roles: userRoles
            };
            res.json(user);
        }
    } catch (err: any) {
        res.status(401).json({ message: `${error_message(err)}` });
    }
});

// Control endpoints for static tokens (list and reload)
const staticTokensControlRouter = express.Router();
// List all static tokens
staticTokensControlRouter.get('/', (req, res) => {
    res.json(staticTokensDef);
});
// Reload static tokens
staticTokensControlRouter.get('/reload', (req, res) => {
    try {
        const result = reloadUserStaticTokens();
        staticTokensDef = result.staticTokensDef;
        staticTokenLookup = result.staticTokenLookup;
        lookupByUserId = result.lookupByUserId;
        res.json(staticTokensDef);
    } catch (err: any) {
        res.status(500).json({ message: `${error_message(err)}` });
    }
});
app.use('/static-tokens', (req, res, next) => {
    try {
        const bearerToken = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice("Bearer ".length) : null;
        if (!bearerToken) {
            throw new Error("Unauthorized: Bearer token not provided");
        }
        if (bearerToken !== ADMIN_ACCESS_TOKEN) {
            throw new Error("Unauthorized: Invalid admin access token");
        }
        next();
    } catch (err: any) {
        res.status(401).json({ message: `${error_message(err)}` });
    }
}, staticTokensControlRouter);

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
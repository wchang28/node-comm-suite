import express, { Request, Response } from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import { loadStaticTokensDef } from './static-tokens.js';
import type {StaticAccessToken, UserId, StaticTokenRow, User } from './types.js';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyOptions } from "jose";
import { type MsEntraIdJwtTokenClaim, MsEntraIdTokenClaims } from '../jwt/ms-entra-id-jwt-token-claim.js';

const PORT: number = (process.env.PORT ? parseInt(process.env.PORT) : 8080);
const LISTEN_HOST: string = process.env.LISTEN_HOST || '0.0.0.0';

const TENANT_ID = process.env.TENANT_ID || '';
if (!TENANT_ID) {
    throw new Error("TENANT_ID environment variable is not set");
}

const EXPECTED_AUDIENCE = process.env.EXPECTED_AUDIENCE || "";

const def = loadStaticTokensDef("static-tokens.json");

const staticTokenLookup: Record<StaticAccessToken, StaticTokenRow> = {};
const userIdLookup: Record<UserId, StaticTokenRow> = {};
def.forEach((row) => {
    staticTokenLookup[row.token] = row;
    userIdLookup[row.userId] = row;
});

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
    new URL(`https://login.microsoftonline.com/${TENANT_ID}/discovery/v2.0/keys`)
);

async function verifyMSEntraIDJWTToken(token: string) {
    const verifyOptions: JWTVerifyOptions = {
        audience: EXPECTED_AUDIENCE ? EXPECTED_AUDIENCE : undefined,
        algorithms: ["RS256"],
        issuer: [`https://login.microsoftonline.com/${TENANT_ID}/v2.0`, `https://sts.windows.net/${TENANT_ID}/`]
    };
    const { payload } = await jwtVerify<MsEntraIdJwtTokenClaim>(token, JWKS, verifyOptions);
    return payload;
}

app.get("/user", async (req: Request, res: Response) => {
    const bearerToken = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice("Bearer ".length) : null;
    if (!bearerToken) {
        res.status(401).json({ message: "Unauthorized" });
        return;
    }
    if (staticTokenLookup[bearerToken] !== undefined) { // the bearer token is a static token found in the static tokens lookup
        const {userId, userName, roles} = staticTokenLookup[bearerToken];
        const user: User = {
            id: userId,
            name: userName,
            roles: Array.isArray(roles) ? roles : [roles]
        };
        res.json(user);
    } else {    // assume it is a Microsoft Entra ID issued JWT token
        const payload = await verifyMSEntraIDJWTToken(bearerToken);
        const claims = new MsEntraIdTokenClaims(payload);
        if (claims.isAppOnlyToken()) {
            res.status(401).json({ message: "Token for service principal is not allowed" });
        } else {
            const userId = claims.getUserId();
            if (!userId) {
                res.status(401).json({ message: "User ID not found in token" });
            } else {
                const userName = userIdLookup[userId]?.userName ?? claims.getUserName();
                if (!userName) {
                    res.status(401).json({ message: "User name not found in token" });
                } else {
                    const roles = userIdLookup[userId]?.roles ?? claims.getRoles();
                    const user: User = {
                        id: userId,
                        name: userName!,
                        roles: Array.isArray(roles) ? roles : [roles]
                    };
                    res.json(user);
                }
            }
        }
    }
});

const server = app.listen(PORT, LISTEN_HOST, () => {
    console.log(`Server running on http://${LISTEN_HOST}:${PORT}`);
});

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sig, () => {
        console.log(`${sig} received, shutting down...`);
        const serverClosedPromise = new Promise<void>((resolve) => {
            server.closeAllConnections();
            server.close(() => {
                console.log(`app server <<closed>>`);
                resolve();
            });
        });
        const promises = Promise.all([
            serverClosedPromise
        ]);
        promises.then(() => {
            console.log(`Shutdown complete.`);
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 10_000).unref();
    });
}
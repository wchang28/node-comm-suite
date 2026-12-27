import express, {Request, Response, NextFunction} from 'express';
import { router as jobRouter } from './job/index.js';
import { RequestGetSet } from '../../request-get-set.js';
import { getPoolsLoader } from '../../pools-loader.js';
import {error_message} from '../../../../utils.js';
import { RemoteDispatcherAbstraction } from '../../remote-dispatcher-abstraction.js';
import { createProxyMiddleware } from 'http-proxy-middleware';
import * as net from "node:net";

const router = express.Router();
export { router };

router.get("/", async (req: Request, res: Response) => {
    const {poolId} = new RequestGetSet(req);
    res.json(await getPoolsLoader().getPoolJSON(poolId));
});

function getProxyToDispatcher(dispatcherPath: string) {
    const defaultFallbackUrl = `http://localhost:8080${dispatcherPath}`;
    // Function to determine if the incoming request is an SSE request
    const isRequestSSE = (req: Request) => {
        const methodIsGET = (req.method === 'GET');
        const pathEndsWithEvents = req.path.endsWith("/events");
        const acceptHeaderIsSSE = req.headers.accept === 'text/event-stream';
        const isSSEReq = methodIsGET && pathEndsWithEvents && acceptHeaderIsSSE;
        if (isSSEReq) {
            console.log(`${new Date().toISOString()} possible SSE request detected: ${req.method} ${req.path}`);
            console.log(`${new Date().toISOString()} SSE request headers:`, req.headers);
        }
        return isSSEReq;
    };
    return createProxyMiddleware<express.Request, express.Response>({
        target: defaultFallbackUrl,
        changeOrigin: true,
        router: async (req, res, options) => {
            const {poolId} = new RequestGetSet(req);
            const { dispatcherBaseUrl } = await getPoolsLoader().getPoolJSON(poolId);
            const target = (dispatcherBaseUrl? `${dispatcherBaseUrl}${dispatcherPath}` : defaultFallbackUrl);
            return target;
        },
        on: {
            proxyReq: (proxyReq, req, res) => {
                const { userAuthorizationForDispatcher } = new RequestGetSet(req);
                proxyReq.setHeader("authorization", userAuthorizationForDispatcher);
                const isSSE = isRequestSSE(req);
                /*
                if (isSSE) {
                    // Disable timeouts on the incoming client request/response
                    req.setTimeout(0);
                    res.setTimeout(0);
                    // Disable timeout on the outgoing proxy request
                    proxyReq.setTimeout(0);
                    // Set the Connection header to keep-alive for SSE requests
                    proxyReq.setHeader('Connection', 'keep-alive');
                    // Enable TCP keep-alive and disable socket timeout on the upstream socket
                    const configureSocket = (socket: net.Socket) => {
                        socket.setTimeout(0);
                        socket.setKeepAlive(true, 60000); // Send TCP keep-alive probes every 60s
                    };
                    if (proxyReq.socket) {
                        configureSocket(proxyReq.socket);
                    } else {
                        proxyReq.on('socket', configureSocket);
                    }
                }
                */
            },
            error: (err, req, res, target) => {
                const error = JSON.parse(JSON.stringify(err));
                console.error(`${new Date().toISOString()} <<Proxy error>> for ${req.method} ${req.path}: ${error_message(error)}`);
                const response:Response = res as any;
                if (response.headersSent) {
                    response.end(); // Prevent crashing if headers were already sent
                } else {
                    // Send a custom fallback response (e.g., 502 Bad Gateway)
                    response.status(502).json({message: `The upstream service is currently unavailable: ${error_message(error)}`});
                }
            }
        }
    });
}

router.use("/me", getProxyToDispatcher("/me"));
router.use("/dispatcher", getProxyToDispatcher("/dispatcher"));

router.use("/job", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const req_gs = new RequestGetSet(req);
        const {poolId, internalSystemsAuthorization} = req_gs;
        const { dispatcherBaseUrl} = await getPoolsLoader().getPoolJSON(poolId);
        const jobDBPool = await getPoolsLoader().getJobDBPool(poolId);
        req_gs.jobDBPool = jobDBPool;
        req_gs.dispatcher = new RemoteDispatcherAbstraction(dispatcherBaseUrl, internalSystemsAuthorization);
        next();
    } catch (error) {
        res.status(500).json({ message: error_message(error) });
    }
}, jobRouter);
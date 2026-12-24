import express, {Request, Response, NextFunction} from 'express';
import { router as jobRouter } from './job/index.js';
import { RequestGetSet } from '../../request-get-set.js';
import { getPoolsLoader } from '../../pools-loader.js';
import {error_message} from '../../../../utils.js';
import { RemoteDispatcherAbstraction } from '../../remote-dispatcher-abstraction.js';
import { createProxyMiddleware } from 'http-proxy-middleware';

const router = express.Router();
export { router };

router.get("/", async (req: Request, res: Response) => {
    const {poolId} = new RequestGetSet(req);
    res.json(await getPoolsLoader().getPoolJSON(poolId));
});

function getProxyToDispatcher(dispatcherPath: string) {
    const defaultFallbackUrl = `http://localhost:8080${dispatcherPath}`;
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
            },
            error: (err, req, res, target) => {
                console.error(`Proxy error: ${error_message(err)}`);
                const response:Response = res as any;
                if (response.headersSent) {
                    response.end(); // Prevent crashing if headers were already sent
                } else {
                    // Send a custom fallback response (e.g., 502 Bad Gateway)
                    response.status(502).json({message: `The upstream service is currently unavailable: ${error_message(err)}`});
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
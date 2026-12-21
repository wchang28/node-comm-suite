import express, {Request, Response, NextFunction} from 'express';
import { router as jobRouter } from './job/index.js';
import { RequestGetSet } from '../request-get-set.js';
import {jobDBPoolFactory} from '../../job-db-pool.js';
import {error_message} from '../../../utils.js';
import { RemoteDispatcherAbstraction } from '../remote-dispatcher-abstraction.js';
import { createProxyMiddleware } from 'http-proxy-middleware';

const router = express.Router();
export { router };

router.get("/", (req: Request, res: Response) => {
    const {poolDef} = new RequestGetSet(req);
    const { poolId, poolName, dispatcherBaseUrl, platform } = poolDef;
    res.json({ poolId, poolName, dispatcherBaseUrl, platform  });
});

function getProxyToDispatcher(dispatcherPath: string) {
    const defaultFallbackUrl = `http://localhost:8080${dispatcherPath}`;
    return createProxyMiddleware<express.Request, express.Response>({
        target: defaultFallbackUrl,
        changeOrigin: true,
        router: async (req, res, options) => {
            const { poolDef } = new RequestGetSet(req);
            const target = (poolDef.dispatcherBaseUrl ? `${poolDef.dispatcherBaseUrl}${dispatcherPath}` : defaultFallbackUrl);
            return target;
        },
        on: {
            proxyReq: (proxyReq, req, res) => {
                const { authorizationForDispatcher } = new RequestGetSet(req);
                proxyReq.setHeader("authorization", authorizationForDispatcher);
            },
            error: (err, req, res, target) => {
                const response = res as express.Response;
                response.status(500).setHeader('Content-Type', 'application/json').json({ message: error_message(err) });
            }
        }
    });
}

router.use("/me", getProxyToDispatcher("/me"));
router.use("/dispatcher", getProxyToDispatcher("/dispatcher"));

router.use("/job", (req: Request, res: Response, next: NextFunction) => {
    try {
        const req_gs = new RequestGetSet(req);
        const {poolDef} = req_gs;
        const {dispatcherBaseUrl, dbConfig} = poolDef;
        const { type, poolConfig, schema } = dbConfig;
        req_gs.jobDBPool = jobDBPoolFactory(type, poolConfig, schema);
        req_gs.dispatcher = new RemoteDispatcherAbstraction(dispatcherBaseUrl, req_gs.authorizationForDispatcher);
        next();
    } catch (error) {
        res.status(500).json({ message: error_message(error) });
    }
}, jobRouter);
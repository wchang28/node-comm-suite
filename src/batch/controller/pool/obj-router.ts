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
    const { poolId, poolName, baseUrl, platform } = poolDef;
    res.json({ poolId, poolName, baseUrl, platform  });
});

function getProxyToDispatcher(dispatcherPath: string) {
    const defaultFallbackUrl = `http://localhost:8080${dispatcherPath}`;
    return createProxyMiddleware<express.Request, express.Response>({
        target: defaultFallbackUrl,
        changeOrigin: true,
        router: async (req, res, options) => {
            const { poolDef } = new RequestGetSet(req);
            const target = (poolDef.baseUrl ? `${poolDef.baseUrl}${dispatcherPath}` : defaultFallbackUrl);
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
/*
const defaultFallbackUrl = `http://localhost:8080/dispatcher`;
const proxyMiddleware = createProxyMiddleware<express.Request, express.Response>({
    target: defaultFallbackUrl, // set default target in case dynamic routing fails
    changeOrigin: true,
    // dynamic routing to the target
    router: async (req, res, options) => {
        const { poolDef } = new RequestGetSet(req);
        const target = (poolDef.baseUrl ? `${poolDef.baseUrl}/dispatcher` : defaultFallbackUrl);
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

router.use("/dispatcher", proxyMiddleware);
*/

router.use("/job", (req: Request, res: Response, next: NextFunction) => {
    try {
        const req_gs = new RequestGetSet(req);
        const {poolDef} = req_gs;
        const {baseUrl, dbConfig} = poolDef;
        const { type, poolConfig, schema } = dbConfig;
        req_gs.jobDBPool = jobDBPoolFactory(type, poolConfig, schema);
        req_gs.dispatcher = new RemoteDispatcherAbstraction(baseUrl, req_gs.authorizationForDispatcher);
        next();
    } catch (error) {
        res.status(500).json({ message: error_message(error) });
    }
}, jobRouter);
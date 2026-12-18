import express, {Request, Response, NextFunction} from 'express';
import { router as objRouter } from './obj-router.js';
import { RequestGetSet } from '../request-get-set.js';
import { PoolId, PoolDef } from '../types.js';

const router = express.Router();
export { router };

const pools: PoolDef[] = [
    {
        poolId: "GRID_3",
        poolName: "Grid #3",
        baseUrl: "http://trdts02.cerberuscapital.com:8080",
        platform: "windows",
        dbConfig: {
            type: "mssql",
            poolConfig: {

            },
            schema: "pool1"
        }
    }
]; // Replace with actual pool definitions

const poolMap: Record<PoolId, PoolDef> = {};
pools.forEach(pool => {
    poolMap[pool.poolId] = pool;
});

router.get("/", (req: Request, res: Response) => {
    res.json(pools.map(({poolId, poolName, baseUrl, platform}) => ({ poolId, poolName, baseUrl, platform })));
});

router.use("/:poolId", (req: Request, res: Response, next: NextFunction) => {
    const poolId = req.params.poolId as PoolId;
    if (!poolMap[poolId]) {
        res.status(404).json({ message: `Pool not found: ${poolId}` });
    } else {
        const req_gs = new RequestGetSet(req);
        req_gs.poolDef = poolMap[poolId];
        next();
    }
}, objRouter);
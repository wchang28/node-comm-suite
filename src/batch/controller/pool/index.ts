import express, {Request, Response, NextFunction} from 'express';
import fs from 'node:fs';
import { router as objRouter } from './obj-router.js';
import { RequestGetSet } from '../request-get-set.js';
import { PoolId, PoolDef } from '../types.js';

const router = express.Router();
export { router };

let pools: PoolDef[] = [];
let poolMap: Record<PoolId, PoolDef> = {};

function getPoolDefs() {
    return pools.map(({poolId, poolName, baseUrl, platform}) => ({ poolId, poolName, baseUrl, platform }));
}

function loadPoolDefs(poolDefsFilePath: string) {
    if (!fs.existsSync(poolDefsFilePath)) {
        throw new Error(`Pool definitions file not found: ${poolDefsFilePath}`);
    }
    const parsedPools = JSON.parse(fs.readFileSync(poolDefsFilePath, "utf8")) as PoolDef[];
    pools = parsedPools;
    poolMap = {};
    pools.forEach(pool => {
        poolMap[pool.poolId] = pool;
    });
}

router.use((req: Request, res: Response, next: NextFunction) => {
    if (pools.length === 0) {
        const { poolDefsFilePath } = new RequestGetSet(req);
        loadPoolDefs(poolDefsFilePath);
    }
    next();
});

router.get("/", (req: Request, res: Response) => {
    res.json(getPoolDefs());
});

router.get("/reload", (req: Request, res: Response) => {
    const { poolDefsFilePath } = new RequestGetSet(req);
    loadPoolDefs(poolDefsFilePath);
    res.json(getPoolDefs());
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
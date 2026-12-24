import express, {Request, Response, NextFunction} from 'express';
import { router as objRouter } from './obj-router.js';
import { RequestGetSet } from '../../request-get-set.js';
import { type PoolId} from '../../types.js';
import { getPoolsLoader } from '../../pools-loader.js';
import { PoolPermission } from '../../../pool-permission.js';

const router = express.Router();
export { router };

router.get("/", async (req: Request, res: Response) => {
    const poolsLoader = getPoolsLoader();
    res.json(await poolsLoader.getJSON());
});

const canReloadPoolsMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const { user } = new RequestGetSet(req);
    const poolPermission = new PoolPermission(user);
    if (poolPermission.canReloadPools) {
        next();
    } else {
        res.status(403).json({ message: 'Forbidden' });
    }
};

router.get("/reload", canReloadPoolsMiddleware, async (req: Request, res: Response) => {
    const { poolDefsFilePath } = new RequestGetSet(req);
    const poolsLoader = getPoolsLoader();
    await poolsLoader.load(poolDefsFilePath);
    res.json(await poolsLoader.getJSON());
});

router.use("/:poolId", async (req: Request, res: Response, next: NextFunction) => {
    const poolId = req.params.poolId as PoolId;
    const validPool = await getPoolsLoader().isValidPool(poolId);
    if (!validPool) {
        res.status(404).json({ message: `Pool not found: ${poolId}` });
    } else {
        const req_gs = new RequestGetSet(req);
        req_gs.poolId = poolId;
        next();
    }
}, objRouter);
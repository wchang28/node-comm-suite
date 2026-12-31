import express, {Request, Response, NextFunction} from 'express';
import { RequestGetSet } from '../request-get-set.js';
import {router as objRouter} from './obj-router.js';
import {type ResourceId, az_management_resource_id} from '../tokens-cache.js';

const router = express.Router();
export { router };

router.get("/", (req: Request, res: Response) => {
    const tokensCache = new RequestGetSet(req).tokensCache;
    res.json(tokensCache.toJSON());
});

router.use("/:resource_id", (req: Request, res: Response, next: NextFunction) => {
    const resourceId = req.params.resource_id as ResourceId;
    if (!resourceId) {
        res.status(400).json({ error: "Resource ID is required" });
    } else {
        const req_gs = new RequestGetSet(req);
        const {tokensCache} = req_gs;
        try {
            if (resourceId === az_management_resource_id) {
                req_gs.resourceAccess = tokensCache.management;
            } else {
                const resourceAccess = tokensCache.getResourceAccess(resourceId);
                if (!resourceAccess) {
                    throw new Error(`Resource access (${resourceId}) not found`);
                } else {
                    req_gs.resourceAccess = resourceAccess;
                }
            }
            next();
        } catch (err) {
            res.status(404).json({ message: (err as Error).message });
        }
    }
}, objRouter);
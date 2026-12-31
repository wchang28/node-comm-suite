import express, {Request, Response, NextFunction} from 'express';
import { RequestGetSet } from '../request-get-set.js';
import {router as objRouter, extendsResourceAccess} from './obj-router.js';
import {type ResourceId, az_management_resource_id, TokensCache} from '../tokens-cache.js';

const router = express.Router();
export { router };

export function extendsTokensCacheJSON(tokensCache: TokensCache) {
    const {
        loggedIn,
        minResourceExpirationTime,
        minResourceExpiration,
        nowTime,
        now,
        management,
        resources
    } = tokensCache.toJSON();
    const ret = {
        loggedIn,
        minResourceExpirationTime,
        minResourceExpiration,
        nowTime,
        now,
        management: extendsResourceAccess(management),
        resources: resources.map(extendsResourceAccess)
    };
    return ret;
}

router.get("/", (req: Request, res: Response) => {
    const {tokensCache} = new RequestGetSet(req);
    res.json(extendsTokensCacheJSON(tokensCache));
});

router.get("/tokens-expired", (req: Request, res: Response) => {
    const {tokensCache} = new RequestGetSet(req);
    const { management, resources } = extendsTokensCacheJSON(tokensCache);
    const expiredResourceIds: ResourceId[] = [];
    if (management.tokenExpired != null && management.tokenExpired) {
        expiredResourceIds.push(management.id);
    }
    for (const resource of resources) {
        if (resource.tokenExpired != null && resource.tokenExpired) {
            expiredResourceIds.push(resource.id);
        }
    }
    res.json(expiredResourceIds);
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
                    throw new Error(`Resource with ID ${resourceId} not found`);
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
import express, {Request, Response, NextFunction} from 'express';
import { RequestGetSet } from '../request-get-set.js';
import { PoolPermission } from '../../pool-permission.js';

const router = express.Router();
export { router };

const canDebugMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const { user } = new RequestGetSet(req);
    const poolPermission = new PoolPermission(user);
    if (poolPermission.canDebug) {
        next();
    } else {
        res.status(403).json({ message: 'Forbidden' });
    }
};

router.use(canDebugMiddleware);

router.get("/dispatcher-user-authorization", (req: Request, res: Response) => {
    const { userAuthorizationForDispatcher } = new RequestGetSet(req);
    res.status(200).contentType('text/plain').end(userAuthorizationForDispatcher);
});

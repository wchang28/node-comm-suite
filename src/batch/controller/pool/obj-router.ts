import express, {Request, Response, NextFunction} from 'express';
import { router as jobRouter } from './job/index.js';
import { RequestGetSet } from '../request-get-set.js';
import {jobDBPoolFactory} from '../../job-db-pool.js';
import {error_message} from '../../../utils.js';
import { RemoteDispatcherAbstraction } from '../remote-dispatcher-abstraction.js';

const router = express.Router();
export { router };

router.get("/", (req: Request, res: Response) => {
    const {poolDef} = new RequestGetSet(req);
    const { poolId, poolName, baseUrl, platform } = poolDef;
    res.json({ poolId, poolName, baseUrl, platform  });
});

// establish proxy router to dispatcher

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
import express from 'express';
import { router as objRouter } from './obj-router.js';
import { JobId } from '../../../../types.js';
import { RequestGetSet } from '../../../request-get-set.js';

const router = express.Router();
export { router };

router.use('/:jobId', async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const jobId = req.params.jobId as JobId;
    const req_gs = new RequestGetSet(req);
    req_gs.jobId = jobId;
    next();
}, objRouter);
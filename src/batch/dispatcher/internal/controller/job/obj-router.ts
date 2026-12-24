import express from 'express';
import { RequestGetSet } from '../../../request-get-set.js';
import type { QueueJobParams } from '../../../../types.js';
import {error_message} from '../../../../../utils.js';

const router = express.Router();
export { router };

router.post("/enqueue", express.json(), async (req: express.Request, res: express.Response) => {
    try {
        const { numTasks } = req.body as QueueJobParams;
        if (!numTasks) {
            throw new Error("numTasks is required");
        }
        if (isNaN(numTasks) || numTasks <= 0) {
            throw new Error("numTasks must be greater than 0");
        }
        const {jobId, dispatcher} = new RequestGetSet(req);
        await dispatcher.queueJob(jobId, numTasks);
        res.status(200).json(await dispatcher.queueJSON());
    } catch (error) {
        res.status(500).json({ message: error_message(error) });
    }
});

router.get("/kill", async (req: express.Request, res: express.Response) => {
    try {
        const {jobId, dispatcher} = new RequestGetSet(req);
        await dispatcher.killJob(jobId);
        res.status(200).json(await dispatcher.toJSON());
    } catch (error) {
        res.status(500).json({ message: error_message(error) });
    }
});
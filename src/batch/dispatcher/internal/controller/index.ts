import express from 'express';
import { router as jobRouter } from './job/index.js';
import { RequestGetSet } from '../../request-get-set.js';

const router = express.Router();
export { router };

router.get('/queue-closed', async (req, res) => {
    const {dispatcher} = new RequestGetSet(req);
    const queueClosed = await dispatcher.isQueueClosed();
    res.json(queueClosed);
});

router.use('/job', jobRouter);
import express from 'express';
import { router as jobRouter } from './job/index.js';
const router = express.Router();

export { router };

router.use('/job', jobRouter);
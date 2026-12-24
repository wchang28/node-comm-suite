import express from 'express';
import { router as forControllerRouter } from './controller/index.js';
import { router as forAutoscalerRouter } from './autoscaler/index.js';

const router = express.Router();
export { router };

router.use('/controller', forControllerRouter);
router.use('/autoscaler', forAutoscalerRouter);
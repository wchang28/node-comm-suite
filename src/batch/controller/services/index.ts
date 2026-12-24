import express, {Request, Response, NextFunction} from 'express';
import { RequestGetSet } from '../request-get-set.js';
import { router as poolRouter } from './pool/index.js';

const router = express.Router();
export { router };

router.get("/me", (req: Request, res: Response) => {
    const {user} = new RequestGetSet(req);
    res.json(user);
});

router.use('/pool', poolRouter);

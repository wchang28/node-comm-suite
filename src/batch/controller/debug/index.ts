import express, {Request, Response, NextFunction} from 'express';
import { RequestGetSet } from '../request-get-set.js';

const router = express.Router();
export { router };

router.get("/dispatcher-user-authorization", (req: Request, res: Response) => {
    const { userAuthorizationForDispatcher } = new RequestGetSet(req);
    res.status(200).contentType('text/plain').end(userAuthorizationForDispatcher);
});

import express, {Request, Response, NextFunction} from 'express';
import { RequestGetSet } from '../request-get-set.js';

const router = express.Router();
export { router };

router.get("/", (req: Request, res: Response) => {
    const {resourceAccess} = new RequestGetSet(req);
    res.json(resourceAccess);
});

router.get("/access-token", (req: Request, res: Response) => {
    const {resourceAccess} = new RequestGetSet(req);
    const accessToken: string = resourceAccess?.access?.access_token ?? "";
    res.status(200).type('text/plain').end(accessToken);
});
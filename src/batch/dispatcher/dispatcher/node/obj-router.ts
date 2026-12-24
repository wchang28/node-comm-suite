import express from 'express';
import {RequestGetSet} from '../../request-get-set.js';
import { dispatcherControlPermissionMiddleware } from '../permission.js';

const router = express.Router();
export { router };

router.get("/",  (req: express.Request, res: express.Response) => {
    const {node} = new RequestGetSet(req);
    res.json(node);
});

const endware = async (req: express.Request, res: express.Response) => {
    const {node, dispatcher} = new RequestGetSet(req);
    const nodeUpdated = await dispatcher.nodeJSON(node.id);
    res.json(nodeUpdated);
};

router.get("/enable", dispatcherControlPermissionMiddleware, async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const {node, dispatcher} = new RequestGetSet(req);
    await dispatcher.setNodesEnabled([node.id], true);
    next();
}, endware);

router.get("/disable", dispatcherControlPermissionMiddleware, async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const {node, dispatcher} = new RequestGetSet(req);
    await dispatcher.setNodesEnabled([node.id], false);
    next();
}, endware);

router.get("/health", async (req: express.Request, res: express.Response) => {
    const {node, dispatcher} = new RequestGetSet(req);
    const healthInfo = await dispatcher.nodeHealth(node.id);
    res.json(healthInfo);
});

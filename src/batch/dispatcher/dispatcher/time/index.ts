import express from 'express';

const router = express.Router();
export { router };

router.get("/iso", (req: express.Request, res: express.Response) => {
    res.json({ time: new Date().toISOString() });
});

router.get("/epoch", (req: express.Request, res: express.Response) => {
    res.json({ time: new Date().getTime() });
});

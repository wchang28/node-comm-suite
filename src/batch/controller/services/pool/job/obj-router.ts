import express from 'express';
import {RequestGetSet} from '../../../request-get-set.js';
import { JobId, Job, Task} from '../../../../types.js';
import { error_message } from '../../../../../utils.js';
import { PoolPermission } from '../../../../pool-permission.js';

const router = express.Router();
export { router };

router.get('/', (req, res) => {
    const {job} = new RequestGetSet(req);
    res.status(200).json(job);
});

export const MAX_TASKS_PER_PAGE = 100;

export async function job_appendTasksPage(req: express.Request, jobId: JobId, tasks: Task[]) {
    if (!tasks || tasks.length === 0) {
        throw new Error('No tasks provided');
    }
    if (tasks.length > MAX_TASKS_PER_PAGE) {
        throw new Error(`Cannot append more than ${MAX_TASKS_PER_PAGE} tasks per page`);
    }
    const {jobDBPool} = new RequestGetSet(req);
    return await jobDBPool.appendTasksPageToJob(jobId, tasks);
}

// Submit a job for processing
export async function job_submit(req: express.Request, job: Job) {
    const {dispatcher} = new RequestGetSet(req);
    const {jobId, numTasks} = job;
    await dispatcher.queueJob(jobId, numTasks); // Queue the job for processing
}

export const queueClosedCheckMiddleware = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const {dispatcher} = new RequestGetSet(req);
    try {
        const queueIsClosed = await dispatcher.isQueueClosed();
        if (queueIsClosed) {
            res.status(403).json({message: 'Queue is currently closed'});
        } else {
            next();
        }
    } catch (error) {
        res.status(500).json({message: error_message(error)});
    }
};

router.post("/append-tasks-page", express.json(), queueClosedCheckMiddleware, async (req, res) => {
    try {
        const tasks = req.body as Task[];
        const {job} = new RequestGetSet(req);
        const updatedJob = await job_appendTasksPage(req, job.jobId, tasks);
        res.status(200).json(updatedJob);
    } catch (error) {
        res.status(500).json({message: error_message(error)});
    }
});

// submit a job for processing
router.get("/submit", queueClosedCheckMiddleware, async (req, res) => {
    try {
        const {job} = new RequestGetSet(req);
        await job_submit(req, job);
        res.status(200).json(job);
    } catch (error) {
        res.status(500).json({message: error_message(error)});
    }
});

const killJobPermissionMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const {user, job} = new RequestGetSet(req);
    if (!user || !(new PoolPermission(user).canKillJob(job))) {
        return res.status(403).json({message: 'Permission denied'});
    }
    if (job.status == "ABORTED" || job.status == "FINISHED") {
        return res.status(400).json({message: 'Cannot kill a job that is already aborted or finished'});
    }
    next();
};

router.get("/kill", killJobPermissionMiddleware, async (req, res) => {
    try {
        const {job, user, jobDBPool, dispatcher} = new RequestGetSet(req);
        await jobDBPool.abortJob(user.id, user.name, job.jobId);
        await dispatcher.killJob(job.jobId);
        const killedJob = await jobDBPool.getJob(job.jobId);
        res.status(200).json(killedJob);
    } catch (error) {
        res.status(500).json({message: error_message(error)});
    }
});

router.get("/trigger-kill", killJobPermissionMiddleware, async (req, res) => {
    try {
        const {job, user, jobDBPool, dispatcher} = new RequestGetSet(req);
        const abortedJob = await jobDBPool.abortJob(user.id, user.name, job.jobId);
        dispatcher.killJob(job.jobId);
        res.status(200).json(abortedJob);
    } catch (error) {
        res.status(500).json({message: error_message(error)});
    }
});

router.get("/resubmit", async (req, res) => {
    try {
        const {job, user, jobDBPool} = new RequestGetSet(req);
        const failedTasksOnly = (req.query.failedTasksOnly === 'true');
        const newJob = await jobDBPool.replicateJob(user.id, user.name, job.jobId, failedTasksOnly);
        await job_submit(req, newJob);
        res.status(200).json(newJob);
    } catch (error) {
        res.status(500).json({message: error_message(error)});
    }
});
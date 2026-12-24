import { Job, User } from './types.js';

export class PoolPermission {
    constructor(public user: User) {
    }
    get userIsAdministrator(): boolean {
        return this.user.roles?.includes('admin') ?? false; // check if the user has the 'admin' role
    }
    canKillJob(job: Job): boolean {
        // Implement your permission logic here
        return this.userIsAdministrator || job.userId === this.user.id; // allow all jobs to be killed if user is admin or owns the job
    }
    get canControlDispatcher(): boolean {
        return this.userIsAdministrator; // only administrators can control the dispatcher
    }
    get canDebug(): boolean {
        return this.userIsAdministrator; // only administrators can debug
    }
    get canReloadPools(): boolean {
        return this.userIsAdministrator; // only administrators can reload pools
    }
}
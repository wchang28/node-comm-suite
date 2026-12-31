import { type TokenGrantReturn, type Resource } from '../../ms-entra-id/token-grant.js';
import {az_management_resouece} from '../utils.js';
import {EventEmitter} from 'node:events';

export type ResourceId = string;

export const az_management_resource_id: ResourceId = "az-management";

export interface ResourceDef {
    id: ResourceId;
    resource: Resource;
}

export interface ResourceAccess extends ResourceDef {
    grant_time: number | null;
    expiration_time: number | null;
    access: TokenGrantReturn | null;
}

export interface TokensCacheEvents {
    "management-access-change": (access: TokenGrantReturn | null) => void;
    "resource-defs-change": (defs: ResourceDef[]) => void;
    "change": () => void;
    "need-to-refresh-all-resource-accesses": () => void;
}

export class TokensCache extends EventEmitter {
    private _management: ResourceAccess = {
        id: az_management_resource_id,
        resource: az_management_resouece,
        grant_time: null,
        expiration_time: null,
        access: null
    };
    private _resourceDefs: ResourceDef[] = [];
    private _resourceAccessMap: Record<ResourceId, ResourceAccess> = {};
    constructor() {
        super();
        this.on("change", () => {
            if (this.loggedIn && this.hasResourceDefs) {
                this.safeEmit('need-to-refresh-all-resource-accesses');
            }
        });
    }
    on<K extends keyof TokensCacheEvents>(event: K, listener: TokensCacheEvents[K]): this {
        return super.on(event, listener);
    }
    off<K extends keyof TokensCacheEvents>(event: K, listener: TokensCacheEvents[K]): this {
        return super.off(event, listener);
    }
    once<K extends keyof TokensCacheEvents>(event: K, listener: TokensCacheEvents[K]): this {
        return super.once(event, listener);
    }
    emit<K extends keyof TokensCacheEvents>(event: K, ...args: Parameters<TokensCacheEvents[K]>): boolean {
        return super.emit(event, ...args);
    }
    safeEmit<K extends keyof TokensCacheEvents>(
        event: K,
        ...args: Parameters<TokensCacheEvents[K]>
    ): void {
        try {
            this.emit(event, ...args);
        } catch (error) {
            console.error(`Error emitting event "${String(event)}":`, error);
        }
    }
    get loggedIn(): boolean {
        return (this._management.access != null);
    }
    get management(): ResourceAccess {
        return this._management;
    }
    // The management access token for Azure Resource Management.
    set managementAccess(access: TokenGrantReturn | null) {
        if (JSON.stringify(this._management.access) !== JSON.stringify(access)) {
            if (access) {
                if (!access.refresh_token) {
                    throw new Error("MRRT refresh token is missing in the access token");
                }
            }
            this._management.access = access;
            const grant_time = Date.now();
            const expiration_time = grant_time + (access?.expires_in ?? 0) * 1000;
            this._management.grant_time = (access ? grant_time : null);
            this._management.expiration_time = (access ? expiration_time : null);
            this.safeEmit('management-access-change', access);
            this.safeEmit("change");
        }
    }
    // the POWERFUL multi-resource refresh token (MRRT) from the management access token, if available.
    get mrrtRefreshToken(): string | null {
        return this._management.access?.refresh_token || null;
    }
    get hasResourceDefs(): boolean {
        return this._resourceDefs && this._resourceDefs.length > 0;
    }
    get resourceDefs(): ResourceDef[] {
        return this._resourceDefs;
    }
    set resourceDefs(defs: ResourceDef[]) {
        if (JSON.stringify(this._resourceDefs) !== JSON.stringify(defs)) {
            this._resourceDefs = defs;
            this._resourceAccessMap = {};
            for (const def of defs) {
                this._resourceAccessMap[def.id] = {
                    ...def,
                    grant_time: null,
                    expiration_time: null,
                    access: null
                };
            }
            this.safeEmit('resource-defs-change', defs);
            this.safeEmit("change");
        }
    }
    getResourceAccess(resourceId: ResourceId): ResourceAccess | null {
        return this._resourceAccessMap[resourceId] || null;
    }
    setResourceAccess(resourceId: ResourceId, access: TokenGrantReturn): void {
        const resource = this._resourceAccessMap[resourceId];
        if (resource && JSON.stringify(resource.access) !== JSON.stringify(access)) {
            resource.access = access;
            const grant_time = Date.now();
            const expiration_time = grant_time + (access?.expires_in ?? 0) * 1000;
            resource.grant_time = grant_time;
            resource.expiration_time = expiration_time;
        }
    }
    get minResourceExpirationTime(): number | null {
        let minTime: number | null = this._management.expiration_time || null;
        for (const resourceId in this._resourceAccessMap) {
            const resource = this._resourceAccessMap[resourceId];
            if (resource.expiration_time != null) {
                if (minTime === null || resource.expiration_time < minTime) {
                    minTime = resource.expiration_time;
                }
            }
        }
        return minTime;
    }
    // format time into local time yyyy-mm-dd hh:mm:ss
    formatTime(epochTime: number): string {
        let date = new Date();
        const offsetMinutes = date.getTimezoneOffset();
        console.log(`date: ${date}`);
        console.log(`offsetMinutes: ${offsetMinutes}`);
        date = new Date(epochTime - offsetMinutes * 60000);
        const yyyy = date.getFullYear();
        const mm = String(date.getMonth() + 1).padStart(2, '0');
        const dd = String(date.getDate()).padStart(2, '0');
        const hh = String(date.getHours()).padStart(2, '0');
        const min = String(date.getMinutes()).padStart(2, '0');
        const ss = String(date.getSeconds()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
    }
    toJSON() {
        const nowTime = Date.now();
        const minResourceExpirationTime = this.minResourceExpirationTime;
        const minResourceExpiration: string | null = (minResourceExpirationTime ? this.formatTime(minResourceExpirationTime) : null);
        const resources = this._resourceDefs.map(({id}) => this._resourceAccessMap[id]);
        return {
            loggedIn: this.loggedIn,
            minResourceExpirationTime,
            minResourceExpiration,
            nowTime,
            now: this.formatTime(nowTime),
            management: this._management,
            resources: resources
        };
    }
}
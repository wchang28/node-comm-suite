import { Request } from 'express';
import {TokensCache, type ResourceAccess} from "./tokens-cache.js";

export class RequestGetSet {
    constructor(private _request: Request) {
    }
    get tokensCache(): TokensCache {
        return (this._request as any as { tokensCache: TokensCache }).tokensCache;
    }
    set tokensCache(value: TokensCache) {
        (this._request as any as { tokensCache: TokensCache }).tokensCache = value;
    }
    get resourceAccess(): ResourceAccess {
        return (this._request as any as { resourceAccess: ResourceAccess }).resourceAccess;
    }
    set resourceAccess(value: ResourceAccess) {
        (this._request as any as { resourceAccess: ResourceAccess }).resourceAccess = value;
    }
}
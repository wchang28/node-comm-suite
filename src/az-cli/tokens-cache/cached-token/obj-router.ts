import express, {Request, Response} from 'express';
import { RequestGetSet } from '../request-get-set.js';
import type { ResourceAccess } from '../tokens-cache.js';
import {decodeJwt} from "../../../jwt/jwt-decode.js";
import type { MsEntraIdJwtTokenClaim } from "../../../ms-entra-id/jwt-token-claim.js";

const router = express.Router();
export { router };

export function extendsResourceAccess(resourceAccess: ResourceAccess) {
    const expiration_time = resourceAccess?.expiration_time;
    const access_token = (resourceAccess?.access?.access_token || null);
    let claim: MsEntraIdJwtTokenClaim | null = null;
    if (access_token) {
        const {payload} = decodeJwt<MsEntraIdJwtTokenClaim>(access_token);
        claim = payload;
    }
    const nowTime = Date.now();
    const tokenExpired: boolean | null = (expiration_time != null ? nowTime > expiration_time : null);
    const msToExpired = (expiration_time != null ? expiration_time - nowTime : null);
    const minutesToExpired = (msToExpired != null ? msToExpired / 60000 : null);
    const output = {
        ...resourceAccess,
        claim,
        nowTime,
        tokenExpired,
        minutesToExpired,
    }
    return output;
}

router.get("/", (req: Request, res: Response) => {
    const {resourceAccess} = new RequestGetSet(req);
    res.json(extendsResourceAccess(resourceAccess));
});

router.get("/access-token", (req: Request, res: Response) => {
    const {resourceAccess} = new RequestGetSet(req);
    const accessToken: string = resourceAccess?.access?.access_token ?? "";
    res.status(200).type('text/plain').end(accessToken);
});
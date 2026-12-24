import type { IAuthorizationToUserLookup } from './types.js';
import type { Request, Response, NextFunction } from 'express';

export function getStaticBearerTokenAuthorizationMiddleWare(staticBearerToken: string | null) {
    return (req: Request, res: Response, next: NextFunction) => {
        const authHeader = req.headers['authorization'];
        //console.log(`staticBearerToken=${staticBearerToken}, Authorization header: ${authHeader}`);
        if (!staticBearerToken) {
            next();
        } else {
            if (authHeader && authHeader === `Bearer ${staticBearerToken}`) {
                next();
            } else {
                res.status(401).json({ error: 'Unauthorized' });
            }
        }
    };
}

export function getUserAuthorizationMiddleware<T extends { user?: any }>(Constructor: new (req: Request) => T, authToUserLookup: IAuthorizationToUserLookup) {
    return async (req: Request, res: Response, next: NextFunction) => {
        const authHeader = req.headers.authorization || "";
        try {
            if (!authHeader) {
                throw new Error("Missing Authorization header");
            }
            const user = await authToUserLookup.lookupForUser(authHeader);
            if (!user) {
                throw new Error("Unauthorized");
            }
            const req_gs = new Constructor(req);
            req_gs.user = user;
            next();
        } catch(err) {
            res.status(401).json({ message: 'Unauthorized' });
        }
    };
}
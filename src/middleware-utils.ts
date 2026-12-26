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
                res.status(401).json({ message: 'Unauthorized' });
            }
        }
    };
}
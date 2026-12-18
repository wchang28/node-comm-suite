import type { IAuthorizationToUserLookup, Authorization, User } from './types.js';

export class UserJSONEncodedInBearerToken implements IAuthorizationToUserLookup {
    constructor() {}
    async lookupForUser(authorization: Authorization) {
        const tokenParts = authorization.split(' ');
        if (tokenParts.length !== 2 || tokenParts[0] !== 'Bearer') {
            throw new Error(`Invalid authorization format: ${authorization}`);
        }
        const bearerToken = tokenParts[1];
        return JSON.parse(decodeURIComponent(bearerToken)) as User;
    }
    makeAuthorizationHeader(user: User): Authorization {
        const userJson = encodeURIComponent(JSON.stringify(user));
        return `Bearer ${userJson}`;
    }
}
import type { IAuthorizationToUserLookup, Authorization, User } from './types.js';

export class UserJSONEncodedInBearerToken implements IAuthorizationToUserLookup {
    constructor() {}
    decode(authorization: Authorization): User {
        const tokenParts = authorization.split(' ');
        if (tokenParts.length !== 2 || tokenParts[0] !== 'Bearer') {
            throw new Error(`Invalid authorization format: ${authorization}`);
        }
        const bearerToken = tokenParts[1];
        try {
            return JSON.parse(decodeURIComponent(bearerToken)) as User;
        } catch (error) {
            throw new Error(`Failed to decode bearer token: ${error}`);
        }
    }
    makeAuthorizationHeader(user: User): Authorization {
        const userJSONEncoded = encodeURIComponent(JSON.stringify(user));
        return `Bearer ${userJSONEncoded}`;
    }
    async lookupForUser(authorization: Authorization) {
        return this.decode(authorization);
    }
}
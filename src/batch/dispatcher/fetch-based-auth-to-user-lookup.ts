import type { IAuthorizationToUserLookup, Authorization } from './types.js';
import type { User } from '../types.js';

export class FetchBasedAuthorizationToUserLookup implements IAuthorizationToUserLookup {
    constructor(private readonly baseUrl: string) {}
    async lookupForUser(authorization: Authorization) {
        const response = await fetch(`${this.baseUrl}/user`, {
            headers: {
                'Authorization': authorization
            }
        });
        if (!response.ok) {
            throw new Error(`Failed to lookup user for authorization: ${authorization}`);
        }
        const ret = await response.json();
        return ret as User;
    }
}
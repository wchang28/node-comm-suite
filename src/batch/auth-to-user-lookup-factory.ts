
import type { IAuthorizationToUserLookup } from './types.js';
import { FetchBasedAuthorizationToUserLookup } from './fetch-based-auth-to-user-lookup.js';
import { UserJSONEncodedInBearerToken } from './user-json-encoded-in-bearer-token.js';
import { parseHandlerUrn } from '../utils.js';

export type SupportedHandler = 'fetch-based-auth-to-user-lookup' | 'user-json-encoded-in-bearer-token';

export function authorizationToUserLookupFactory(urn: string): IAuthorizationToUserLookup {
    const { handler: handlerString, params } = parseHandlerUrn(urn);
    console.log(`Parsed handler: ${handlerString}, params: ${JSON.stringify(params)}`);
    const handler = handlerString as SupportedHandler;
    if (handler === "fetch-based-auth-to-user-lookup") {
        const baseUrl = params['base_url'];
        if (!baseUrl) {
            throw new Error(`base_url is required in the URN for handler: ${handler}`);
        }
        console.log(`Creating FetchBasedAuthorizationToUserLookup with baseUrl: ${baseUrl}`);
        return new FetchBasedAuthorizationToUserLookup(baseUrl);
    }
    else if (handler === "user-json-encoded-in-bearer-token") {
        console.log(`Creating UserJSONEncodedInBearerToken`);
        return new UserJSONEncodedInBearerToken();
    }
    throw new Error(`Unknown handler: ${handler}`);
}


import type { IAuthorizationToUserLookup } from './types.js';
import { FetchBasedAuthorizationToUserLookup } from './fetch-based-auth-to-user-lookup.js';
import { parseHandlerUrn } from '../../utils.js';

export type SupportedHandler = 'fetch-based-auth-to-user-lookup';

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
    throw new Error(`Unknown handler: ${handler}`);
}

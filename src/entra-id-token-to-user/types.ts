import {GenericUser} from '../types.js';

export type StaticAccessToken = string;
export type UserId = string;

export interface StaticTokenRow {
    token: StaticAccessToken;
    userId: UserId;
    userName: string;
    roles: string | string[];
}

export type StaticTokensDef = StaticTokenRow[];
export type User = GenericUser<string>;
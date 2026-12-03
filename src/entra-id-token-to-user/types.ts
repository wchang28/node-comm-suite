import {GenericUser} from '../types.js';

export type StaticAccessToken = string;
export type UserId = string;

export interface StaticTokenRow {
    userId: UserId;
    userName: string;
    token: StaticAccessToken;
    roles: string | string[];
}

export type StaticTokensDef = StaticTokenRow[];
export type User = GenericUser<string>;
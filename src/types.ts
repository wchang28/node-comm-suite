export interface GenericUser<RT = string> {
    id: string;
    name: string;
    roles?: RT[];
}

export interface RequestContent<T = any> {
    path: string;
    method: string;
    body?: T;
    headers?: Record<string, string>;
}

export interface ResponseContent<T = any> {
    status: number;
    headers: Record<string, string>;
    body?: T;
}
import {type RequestContent, type ResponseContent} from "./types.js";
import {is_json_content} from "./utils.js";

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

const HOP_BY_HOP_HEADERS = new Set([
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);

// Normalize headers by removing hop-by-hop headers and other restricted headers before forwarding requests
function normalizeHeaders(headers: Record<string, string> | undefined): Record<string, string> {
    const normalized: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers || {})) {
        const lowerKey = key.toLowerCase();
        if (!HOP_BY_HOP_HEADERS.has(lowerKey) && lowerKey !== 'host' && lowerKey !== 'content-length') {
            normalized[lowerKey] = value;
        }
    }
    return normalized;
}

export async function relayFetchRequest(
    baseUrl: string,
    requestContent: RequestContent,
    bearerToken: string | null = null,
    requestTimeoutMS: number = DEFAULT_REQUEST_TIMEOUT_MS
) {
    const {path, method} = requestContent;
    if (!path || !path.startsWith('/')) {
        return {
            status: 400,
            headers: {'content-type': 'application/json'},
            body: {message: 'Request path must start with /'},
        } as ResponseContent<any>;
    }
    let {body, headers} = requestContent;
    headers = normalizeHeaders(headers);
    const contentType: string | undefined = headers['content-type'];
    if (contentType && is_json_content(contentType) && body !== undefined) {
        try {
            body = JSON.stringify(body);
            headers['content-type'] = 'application/json';
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to serialize JSON request body';
            return {
                status: 400,
                headers: {'content-type': 'application/json'},
                body: {message},
            } as ResponseContent<any>;
        }
    } else if (body !== undefined && body !== null && typeof body !== 'string') {
        body = String(body);
    }
    if (body === null) {
        body = undefined;
    }

    let url: URL;
    try {
        url = new URL(path, baseUrl);
        // Ensure the resolved URL stays within the same origin as the base URL
        if (url.origin !== new URL(baseUrl).origin) {
            throw new Error(`Request path resolves outside the local server origin: ${path}`);
        }
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid request path';
        return {
            status: 400,
            headers: {'content-type': 'application/json'},
            body: {message},
        } as ResponseContent<any>;
    }

    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), requestTimeoutMS);
    let response: globalThis.Response;
    try {
        if (bearerToken) {
            headers['authorization'] = `Bearer ${bearerToken}`;
        }
        response = await fetch(url, {method, body, headers, signal: abortController.signal});
    } catch (err) {
        const timedOut = abortController.signal.aborted;
        const message = timedOut
            ? `Request timed out after ${requestTimeoutMS}ms`
            : (err instanceof Error ? err.message : 'Failed to reach local server');
        return {
            status: timedOut ? 504 : 502,
            headers: {'content-type': 'application/json'},
            body: {message},
        } as ResponseContent<any>;
    } finally {
        clearTimeout(timeout);
    }

    let responseBody: string;
    try {
        responseBody = await response.text();
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to read local server response';
        return {
            status: 502,
            headers: {'content-type': 'application/json'},
            body: {message},
        } as ResponseContent<any>;
    }
    const status = response.status;
    let responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
        if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase()) && key.toLowerCase() !== 'content-length') {
            responseHeaders[key] = value;
        }
    });
    let resBody: any = (responseBody ? responseBody : undefined);
    const resContentType = responseHeaders['content-type'];
    if (resContentType && is_json_content(resContentType) && resBody) {
        try {
            resBody = JSON.parse(responseBody);
        } catch (err) {
            console.error(`[${new Date().toISOString()}] Failed to parse JSON response:`, err);
            resBody = responseBody;
        }
    }
    return {status, headers: responseHeaders, body: resBody} as ResponseContent<any>;
}
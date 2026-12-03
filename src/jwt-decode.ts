/** JOSE header of a JWT (RFC 7515 / RFC 7519). */
export interface JwtHeader {
    /** Algorithm: the signing algorithm used, e.g. "HS256", "RS256", "ES256" (or "none" for unsigned tokens). */
    alg?: string;
    /** Type: the media type of the token, usually "JWT". */
    typ?: string;
    /** Key ID: identifies which key was used to sign the token, used to pick the matching key from a JWKS. */
    kid?: string;
    /** X.509 certificate SHA-1 thumbprint (base64url-encoded) of the certificate whose key signed the token. */
    x5t?: string;
    /** Any other (non-standard or less common) header parameters. */
    [key: string]: unknown;
}

/** Claims set (payload) of a JWT. The named fields are the registered claims from RFC 7519 section 4.1. */
export interface JwtPayload {
    /** Issuer: who created and signed the token, e.g. an identity provider URL. */
    iss?: string;
    /** Subject: who the token is about, typically a user or client ID. */
    sub?: string;
    /** Audience: the recipient(s) the token is intended for; a single string or an array of strings. */
    aud?: string | string[];
    /** Expiration time: seconds since the Unix epoch after which the token must not be accepted. */
    exp?: number;
    /** Not before: seconds since the Unix epoch before which the token must not be accepted. */
    nbf?: number;
    /** Issued at: seconds since the Unix epoch when the token was created. */
    iat?: number;
    /** JWT ID: a unique identifier for the token, useful for preventing replay. */
    jti?: string;
    /** Any other (private or public) claims, e.g. "name", "email", "roles", "scope". */
    [key: string]: unknown;
}

export interface DecodedJwt<P extends JwtPayload = JwtPayload, H extends JwtHeader = JwtHeader> {
    header: H;
    payload: P;
    signature: string;  // base64url-encoded signature (not verified)
}

export class InvalidJwtError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "InvalidJwtError";
    }
}

function base64UrlDecodeToString(input: string): string {
    if (!/^[A-Za-z0-9_-]*$/.test(input)) {
        throw new InvalidJwtError("invalid base64url characters");
    }
    // convert base64url to base64 and restore padding
    let b64 = input.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4;
    if (pad === 1) throw new InvalidJwtError("invalid base64url length");
    if (pad) b64 += "=".repeat(4 - pad);
    return Buffer.from(b64, "base64").toString("utf-8");
}

function parseJsonSegment<T>(segment: string, name: string): T {
    let json: string;
    try {
        json = base64UrlDecodeToString(segment);
    } catch (e) {
        throw new InvalidJwtError(`invalid ${name}: ${(e as Error).message}`);
    }
    let obj: unknown;
    try {
        obj = JSON.parse(json);
    } catch (e) {
        throw new InvalidJwtError(`invalid ${name} JSON: ${(e as Error).message}`);
    }
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
        throw new InvalidJwtError(`invalid ${name}: not a JSON object`);
    }
    return obj as T;
}

/**
 * Decodes a JWT (JWS compact serialization) into its header, payload and signature.
 * NOTE: this does NOT verify the signature. Never trust the claims of an unverified token
 * for authentication/authorization decisions.
 */
export function decodeJwt<P extends JwtPayload = JwtPayload, H extends JwtHeader = JwtHeader>(token: string): DecodedJwt<P, H> {
    if (typeof token !== "string" || token.length === 0) {
        throw new InvalidJwtError("token must be a non-empty string");
    }
    const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
    if (parts.length !== 3) {
        throw new InvalidJwtError(`token must have 3 parts, got ${parts.length}`);
    }
    const [headerSeg, payloadSeg, signature] = parts as [string, string, string];
    const header = parseJsonSegment<H>(headerSeg, "header");
    const payload = parseJsonSegment<P>(payloadSeg, "payload");
    return { header, payload, signature };
}

/**
 * Returns true if the token's "exp" claim is in the past (with optional clock skew in seconds).
 * Returns false if there is no "exp" claim.
 */
export function isJwtExpired(payload: JwtPayload, clockSkewSeconds = 0): boolean {
    if (typeof payload.exp !== "number") return false;
    const nowSeconds = Math.floor(Date.now() / 1000);
    return payload.exp + clockSkewSeconds <= nowSeconds;
}

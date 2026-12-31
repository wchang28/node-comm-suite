import { isJwtExpired, type JwtPayload } from "../jwt/jwt-decode.js";

/**
 * Claims found in Microsoft Entra ID (formerly Azure AD) access tokens and ID tokens.
 * Some claims only appear in v1.0 tokens, some only in v2.0 tokens (see `ver`), and many
 * appear only for user tokens, only for app-only tokens, or only when configured as optional claims.
 * Reference: https://learn.microsoft.com/entra/identity-platform/access-token-claims-reference
 *            https://learn.microsoft.com/entra/identity-platform/id-token-claims-reference
 */
export interface MsEntraIdJwtTokenClaim extends JwtPayload {
    // ---------- registered claims (narrowed for Entra ID) ----------

    /** Audience: the app the token is for. App ID URI (e.g. "api://...") or client ID (GUID). Always a single string in Entra ID. */
    aud?: string;
    /** Issuer: the security token service and tenant, e.g. "https://login.microsoftonline.com/{tid}/v2.0" (v2.0) or "https://sts.windows.net/{tid}/" (v1.0). */
    iss?: string;
    /** Subject: unique per user per application (pairwise). Use `oid` to identify a user across apps. */
    sub?: string;

    // ---------- token metadata ----------

    /** Token version: "1.0" or "2.0". */
    ver?: "1.0" | "2.0";
    /** Identity provider that authenticated the subject, e.g. "live.com" or another tenant's issuer for guest users. Absent when it equals the issuer. */
    idp?: string;
    /** Opaque internal claim used by Entra ID to reuse tokens. Do not rely on its value. */
    aio?: string;
    /** Opaque internal claim used by Entra ID to revalidate tokens. Do not rely on its value. */
    rh?: string;
    /** Token identifier claim, equivalent to `jti`. Opaque, unique per token. */
    uti?: string;
    /** Indicates whether the token is for an "app" (app-only) or a "user". Optional claim; only present when configured. */
    idtyp?: "app" | "user";
    /** Time (seconds since the Unix epoch) when the user last authenticated. */
    auth_time?: number;

    // ---------- tenant and subject identity ----------

    /** Tenant ID: GUID of the Entra ID tenant the user signed in to. */
    tid?: string;
    /** Object ID: immutable GUID of the user or service principal in the tenant; stable across applications. */
    oid?: string;
    /** User's full display name. Not guaranteed unique; for display only. */
    name?: string;
    /** User's given (first) name. */
    given_name?: string;
    /** User's family (last) name. */
    family_name?: string;
    /** Primary username (usually email or UPN) in v2.0 tokens. Mutable; for display only, not for authorization. */
    preferred_username?: string;
    /** Username in v1.0 tokens. Mutable; for display only. */
    unique_name?: string;
    /** User principal name, e.g. "user@contoso.com". */
    upn?: string;
    /** User's email address, if one is available. */
    email?: string;
    /** Login hint that can be passed back to sign the user in again without prompting. */
    login_hint?: string;
    /** Session ID: identifies the user's sign-in session. */
    sid?: string;
    /** Client IP address the user authenticated from. */
    ipaddr?: string;
    /** On-premises security identifier (SID) of a user synced from Active Directory. */
    onprem_sid?: string;
    /** Two-letter country/region code of the user. Optional claim. */
    ctry?: string;
    /** Two-letter country/region code of the user's tenant. Optional claim. */
    tenant_ctry?: string;

    // ---------- client application ----------

    /** v1.0: Application (client) ID of the app that requested the token. */
    appid?: string;
    /** v2.0: Application (client) ID of the app that requested the token (authorized party). */
    azp?: string;
    /** v1.0: How the client authenticated: "0" public client, "1" client secret, "2" certificate. */
    appidacr?: "0" | "1" | "2";
    /** v2.0: How the client authenticated: "0" public client, "1" client secret, "2" certificate. */
    azpacr?: "0" | "1" | "2";

    // ---------- authentication ----------

    /** v1.0: Authentication context class: "0" means the user did not meet ISO/IEC 29115 requirements, "1" means they did. */
    acr?: string;
    /** v1.0: Authentication methods used, e.g. ["pwd", "mfa"]. */
    amr?: string[];
    /** Nonce sent in the authorization request (ID tokens), used to prevent replay. */
    nonce?: string;
    /** Code hash (ID tokens): hash of the authorization code, when returned together with a code. */
    c_hash?: string;
    /** Access token hash (ID tokens): hash of the access token, when returned together with an access token. */
    at_hash?: string;

    // ---------- authorization ----------

    /** Delegated permissions (scopes) granted to the app on behalf of the user, space-separated, e.g. "User.Read Mail.Send". */
    scp?: string;
    /** App roles assigned to the user or application. */
    roles?: string[];
    /** Tenant-wide Entra ID directory role template IDs assigned to the user (e.g. Global Administrator). */
    wids?: string[];
    /** Group object IDs the user belongs to. Only present when the groups claim is configured and the user is in fewer groups than the limit. */
    groups?: string[];
    /** Present and true (v2.0 implicit flow) when the user is in too many groups to include them in the token; query Microsoft Graph instead. */
    hasgroups?: boolean;
    /** Group overage: maps claim names (e.g. "groups") to a source in `_claim_sources` when there are too many groups to include. */
    _claim_names?: Record<string, string>;
    /** Group overage: sources (e.g. a Microsoft Graph endpoint) from which the overflowing claims can be fetched. */
    _claim_sources?: Record<string, { endpoint?: string; [key: string]: unknown }>;

    // ---------- client capabilities ----------

    /** Client capabilities, e.g. ["CP1"] when the client supports Continuous Access Evaluation (CAE). */
    xms_cc?: string[];
    /** Preferred data location for Multi-Geo tenants. Optional claim. */
    xms_pdl?: string;
    /** User's preferred language. Optional claim. */
    xms_pl?: string;
    /** Tenant's preferred language. Optional claim. */
    xms_tpl?: string;
}

/** Read-only wrapper around Microsoft Entra ID token claims with helper methods. */
export class MsEntraIdTokenClaims {
    constructor(public readonly claims: MsEntraIdJwtTokenClaim) {}

    /**
     * Returns true if the token is an app-only token (issued to a service principal using its own credentials),
     * false if it was issued on behalf of a signed-in user.
     * Uses the `idtyp` optional claim when present; otherwise falls back to the absence of `scp`,
     * since delegated (user) access tokens always carry `scp`.
     * Only meaningful for access tokens whose signature has been verified.
     */
    isAppOnlyToken(): boolean {
        if (this.claims.idtyp) return this.claims.idtyp === "app";
        return this.claims.scp === undefined;
    }

    /**
     * Returns the user ID: the object ID (`oid`) of the user, or of the service principal for app-only tokens.
     * `oid` is immutable and the same across all applications in the tenant, unlike `sub` (unique per app)
     * or `preferred_username`/`upn`/`email` (mutable). Combine with `tid` if you need an ID that is unique across tenants.
     * Returns undefined if the token has no `oid` claim.
     */
    getUserId(): string | undefined {
        return this.claims.oid;
    }

    /**
     * Returns the application (client) ID of the app that requested the token:
     * `azp` in v2.0 tokens, `appid` in v1.0 tokens.
     * Note this is the calling client app, not the API the token is for (that is `aud`).
     * Returns undefined if neither claim is present (e.g. ID tokens, where the client ID is in `aud`).
     */
    getApplicationId(): string | undefined {
        return this.claims.azp ?? this.claims.appid;
    }

    /**
     * Returns the tenant ID (`tid`): the GUID of the Entra ID tenant the user or service principal signed in to.
     * For guest (B2B) users this is the resource tenant they signed in to, not their home tenant.
     * The value "9188040d-6c67-4c5b-b112-36a304b66dad" indicates a personal Microsoft account.
     * Returns undefined if the token has no `tid` claim.
     */
    getTenantId(): string | undefined {
        return this.claims.tid;
    }

    /**
     * Returns the token version: "1.0" or "2.0".
     * Uses the `ver` claim; if it is missing, infers the version from `iss`
     * (v2.0 issuers end with "/v2.0", v1.0 issuers are "https://sts.windows.net/{tid}/").
     * The version is decided by the API's app registration (accessTokenAcceptedVersion), not by the endpoint the client called.
     * Returns undefined if it cannot be determined.
     */
    getTokenVersion(): "1.0" | "2.0" | undefined {
        const ver = this.claims.ver;
        if (ver === "1.0" || ver === "2.0") return ver;
        const iss = this.claims.iss;
        if (iss) {
            if (/\/v2\.0\/?$/.test(iss)) return "2.0";
            if (iss.startsWith("https://sts.windows.net/")) return "1.0";
        }
        return undefined;
    }

    /**
     * Returns the best available user name, checking claims in this order:
     * `preferred_username` (v2.0), `upn`, `unique_name` (v1.0), `email`, then `name` (display name) as a last resort.
     * These claims are mutable and for display only; use getUserId() to identify the user.
     * Returns undefined if none is present, which is normal for app-only tokens.
     */
    getUserName(): string | undefined {
        const c = this.claims;
        const candidates = [c.preferred_username, c.upn, c.unique_name, c.email, c.name];
        return candidates.find((v): v is string => typeof v === "string" && v.trim().length > 0);
    }

    /**
     * Returns the delegated permissions (scopes) granted to the app on behalf of the user,
     * parsed from the space-separated `scp` claim, e.g. "User.Read Mail.Send" -> ["User.Read", "Mail.Send"].
     * Returns an empty array if there is no `scp` claim, which is normal for app-only tokens
     * (their permissions are in `roles` instead).
     */
    getScopes(): string[] {
        const scp = this.claims.scp;
        if (typeof scp !== "string") return [];
        return scp.split(" ").filter((s) => s.length > 0);
    }

    /**
     * Returns the app roles from the `roles` claim, e.g. ["Admin", "Reader"].
     * For user tokens these are the app roles assigned to the user (or to their groups);
     * for app-only tokens they are the application permissions granted to the service principal.
     * Returns an empty array if there is no `roles` claim.
     */
    getRoles(): string[] {
        const roles = this.claims.roles;
        if (!Array.isArray(roles)) return [];
        return roles.filter((r): r is string => typeof r === "string" && r.length > 0);
    }

    /**
     * Returns true if the token has expired, based on the `exp` claim (seconds since the Unix epoch).
     * `clockSkewSeconds` adds a grace period to tolerate clock differences between the issuer and this server
     * (30-60 seconds is common). Returns false if the token has no `exp` claim.
     * Note: this does not check `nbf` (not before) or verify the signature.
     */
    isExpired(clockSkewSeconds = 0): boolean {
        return isJwtExpired(this.claims, clockSkewSeconds);
    }
}

export function getJWKSetUrl(tenantId: string): string {
    return `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`;
}

export function getValidTokenIssuers(tenantId: string): string[] {
    return [
        `https://login.microsoftonline.com/${tenantId}/v2.0`,   // Microsoft Entra ID token version v2.0 endpoint
        `https://sts.windows.net/${tenantId}/`  // Microsoft Entra ID token version v1.0 endpoint
    ];
}

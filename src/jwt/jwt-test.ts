import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { decodeJwt, isJwtExpired, InvalidJwtError, type JwtHeader } from "./jwt-decode.js";
import { MsEntraIdTokenClaims, type MsEntraIdJwtTokenClaim } from "../ms-entra-id/jwt-token-claim.js";
import { createRemoteJWKSet, jwtVerify } from "jose";

export function testBase64Encode(): string {
    const o ={"typ":"JWT","alg":"RS256","x5t":"rtsFT-b-7LuY7DVYeSNKcIJ7Vnc","kid":"rtsFT-b-7LuY7DVYeSNKcIJ7Vnc"};
    const json = JSON.stringify(o);
    const buff = Buffer.from(json, 'utf-8');
    const b64 = buff.toString('base64');
    return b64;
}
export function testBase64Decode(base64S: string): string {
    const buff = Buffer.from(base64S, 'base64')
    const s = buff.toString('utf-8');
    return s;
}


// ---------------------------------------------------------------------------
// Tests for decodeJwt() and MsEntraIdTokenClaims
// Run with: npm run transpile && node dist/jwt-test.js
// ---------------------------------------------------------------------------

const TENANT_ID = "72f988bf-86f1-41af-91ab-2d7cd011db47";
const USER_OID = "11111111-2222-3333-4444-555555555555";
const SP_OID = "66666666-7777-8888-9999-000000000000";
const CLIENT_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

const JWKS = createRemoteJWKSet(
    new URL(`https://login.microsoftonline.com/${TENANT_ID}/discovery/v2.0/keys`)
);

export async function verifyEntraIdToken(token: string): Promise<MsEntraIdTokenClaims> {
    const { payload } = await jwtVerify<MsEntraIdJwtTokenClaim>(token, JWKS, {
        algorithms: ["RS256"],                                          // never trust the token's alg
        issuer: `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,  // v1.0: https://sts.windows.net/${TENANT_ID}/
        audience: "api://<your-api-client-id>",                         // your API's App ID URI or client ID
        clockTolerance: 60,                                             // seconds of clock skew
    });
    return new MsEntraIdTokenClaims(payload);                           // throws above if anything is invalid
}

/** Builds an unsigned test JWT (header.payload.signature) with a fake signature. */
function makeJwt(header: object, payload: object): string {
    const enc = (o: object) => Buffer.from(JSON.stringify(o), "utf-8").toString("base64url");
    return `${enc(header)}.${enc(payload)}.fake-signature`;
}

const header: JwtHeader = { typ: "JWT", alg: "RS256", kid: "rtsFT-b-7LuY7DVYeSNKcIJ7Vnc", x5t: "rtsFT-b-7LuY7DVYeSNKcIJ7Vnc" };
const nowSeconds = Math.floor(Date.now() / 1000);

function testDecodeV2UserToken(): void {
    const payload: MsEntraIdJwtTokenClaim = {
        aud: "api://my-api",
        iss: `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,
        iat: nowSeconds - 60,
        nbf: nowSeconds - 60,
        exp: nowSeconds + 3600,
        ver: "2.0",
        tid: TENANT_ID,
        oid: USER_OID,
        sub: "pairwise-subject-for-this-app",
        azp: CLIENT_ID,
        azpacr: "0",
        name: "Zoë Müller ✓",   // non-ASCII to exercise UTF-8 and base64url decoding
        preferred_username: "zoe@contoso.com",
        scp: "User.Read  Mail.Send",
        roles: ["Admin", "Reader"],
    };
    const token = makeJwt(header, payload);
    const decoded = decodeJwt<MsEntraIdJwtTokenClaim>(token);

    assert.deepEqual(decoded.header, header);
    assert.deepEqual(decoded.payload, payload);
    assert.equal(decoded.signature, "fake-signature");
    assert.equal(isJwtExpired(decoded.payload), false);

    const claims = new MsEntraIdTokenClaims(decoded.payload);
    assert.equal(claims.isAppOnlyToken(), false);
    assert.equal(claims.getUserId(), USER_OID);
    assert.equal(claims.getApplicationId(), CLIENT_ID);
    assert.equal(claims.getTenantId(), TENANT_ID);
    assert.equal(claims.getTokenVersion(), "2.0");
    assert.equal(claims.getUserName(), "zoe@contoso.com");
    assert.deepEqual(claims.getScopes(), ["User.Read", "Mail.Send"]);
    assert.deepEqual(claims.getRoles(), ["Admin", "Reader"]);
    console.log("ok - v2.0 user (delegated) token");
}

function testDecodeV1AppOnlyToken(): void {
    // v1.0 app-only token: no `ver` (version inferred from iss), no `scp`, `sub` === `oid`
    const payload: MsEntraIdJwtTokenClaim = {
        aud: "https://my-api.contoso.com",
        iss: `https://sts.windows.net/${TENANT_ID}/`,
        iat: nowSeconds - 7200,
        nbf: nowSeconds - 7200,
        exp: nowSeconds - 3600,   // expired an hour ago
        tid: TENANT_ID,
        oid: SP_OID,
        sub: SP_OID,
        appid: CLIENT_ID,
        appidacr: "1",
        roles: ["Data.Read.All"],
    };
    const decoded = decodeJwt<MsEntraIdJwtTokenClaim>(`Bearer ${makeJwt(header, payload)}`);
    assert.equal(isJwtExpired(decoded.payload), true);

    const claims = new MsEntraIdTokenClaims(decoded.payload);
    assert.equal(claims.isAppOnlyToken(), true);
    assert.equal(claims.getUserId(), SP_OID);
    assert.equal(claims.getApplicationId(), CLIENT_ID);
    assert.equal(claims.getTenantId(), TENANT_ID);
    assert.equal(claims.getTokenVersion(), "1.0");
    assert.equal(claims.getUserName(), undefined);
    assert.deepEqual(claims.getScopes(), []);
    assert.deepEqual(claims.getRoles(), ["Data.Read.All"]);
    console.log("ok - v1.0 app-only token (Bearer prefix, expired)");
}

function testIdtypOverridesScp(): void {
    const claims = new MsEntraIdTokenClaims({ idtyp: "app", scp: "User.Read" });
    assert.equal(claims.isAppOnlyToken(), true);
    assert.equal(new MsEntraIdTokenClaims({ idtyp: "user" }).isAppOnlyToken(), false);
    console.log("ok - idtyp takes precedence over scp");
}

function testInvalidTokens(): void {
    const good = makeJwt(header, { sub: "x" });
    const [h, p] = good.split(".");
    const cases: [string, string][] = [
        ["", "empty string"],
        ["a.b", "two parts"],
        ["a.b.c.d", "four parts"],
        [`${h}.not*base64.sig`, "invalid base64url characters"],
        [`${h}.${Buffer.from("not json").toString("base64url")}.sig`, "payload is not JSON"],
        [`${h}.${Buffer.from("[1,2]").toString("base64url")}.sig`, "payload is a JSON array"],
        [`${Buffer.from("null").toString("base64url")}.${p}.sig`, "header is JSON null"],
    ];
    for (const [token, description] of cases) {
        assert.throws(() => decodeJwt(token), InvalidJwtError, `expected InvalidJwtError for: ${description}`);
    }
    console.log(`ok - ${cases.length} invalid tokens rejected`);
}

function testExpiryClockSkew(): void {
    assert.equal(isJwtExpired({}), false);                                // no exp claim
    assert.equal(isJwtExpired({ exp: nowSeconds - 10 }), true);           // just expired
    assert.equal(isJwtExpired({ exp: nowSeconds - 10 }, 60), false);      // within 60s skew
    console.log("ok - isJwtExpired with clock skew");
}

export function testJwtDecode(): void {
    testDecodeV2UserToken();
    testDecodeV1AppOnlyToken();
    testIdtypOverridesScp();
    testInvalidTokens();
    testExpiryClockSkew();
    console.log("all jwt tests passed");
}

// run only when executed directly (not when imported, e.g. by test-base64-encode.ts)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        testJwtDecode();
    } catch (err) {
        console.error("jwt tests FAILED:", err);
        process.exitCode = 1;
    }
}

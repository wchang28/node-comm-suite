import * as fs from "fs";
import { error_message } from "../utils.js";
import type { StaticTokenRow, StaticTokensDef } from "./types.js";

// load and validate a StaticTokensDef JSON file, e.g.
// [{"token": "some-token", "userId": "00000000-0000-0000-0000-000000000001", "userName": "Test Person", "roles": ["admin"]}]
// "roles" may be a single string or an array of strings
export function loadStaticTokensDef(filePath: string): StaticTokensDef {
    const content = fs.readFileSync(filePath, "utf8");
    let parsed: unknown;
    try {
        parsed = JSON.parse(content);
    } catch (error) {
        throw new Error(`Invalid JSON in static tokens file ${filePath}: ${error_message(error as any)}`);
    }
    if (!Array.isArray(parsed)) {
        throw new Error(`Static tokens file ${filePath} must contain a JSON array`);
    }
    const seenTokens = new Set<string>();
    return parsed.map((item, i): StaticTokenRow => {
        if (!item || typeof item !== "object") {
            throw new Error(`Static tokens file ${filePath}: item ${i} must be an object`);
        }
        const { token, userId, userName, roles } = item as Record<string, unknown>;
        for (const [name, value] of [["token", token], ["userId", userId], ["userName", userName]] as const) {
            if (typeof value !== "string" || value.length === 0) {
                throw new Error(`Static tokens file ${filePath}: item ${i} must have a non-empty string "${name}"`);
            }
        }
        const rolesValid = typeof roles === "string" || (Array.isArray(roles) && roles.every((r) => typeof r === "string"));
        if (!rolesValid) {
            throw new Error(`Static tokens file ${filePath}: item ${i} "roles" must be a string or an array of strings`);
        }
        if (seenTokens.has(token as string)) {
            throw new Error(`Static tokens file ${filePath}: item ${i} has a duplicate "token"`);
        }
        seenTokens.add(token as string);
        return { token: token as string, userId: userId as string, userName: userName as string, roles: roles as string | string[] };
    });
}

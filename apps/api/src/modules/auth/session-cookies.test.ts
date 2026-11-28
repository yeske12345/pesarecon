import { describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  getSessionTokenFromCookies,
  parseCookies,
} from "./cookies.js";
import { generateSessionToken, hashSessionToken } from "./session.js";

describe("session tokens", () => {
  it("generates unique random tokens and deterministic SHA-256 hashes", () => {
    const tokenA = generateSessionToken();
    const tokenB = generateSessionToken();

    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(40);

    const hashA1 = hashSessionToken(tokenA);
    const hashA2 = hashSessionToken(tokenA);
    const hashB = hashSessionToken(tokenB);

    expect(hashA1).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA1).toBe(hashA2);
    expect(hashA1).not.toBe(hashB);
    expect(hashA1).not.toBe(tokenA);
  });
});

describe("session cookies", () => {
  it("parses cookie headers safely including values with '=' and malformed encoding", () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies("")).toEqual({});

    const parsed = parseCookies(
      `theme=light; ${SESSION_COOKIE_NAME}=abc%3D123==; broken=%E0%A4%A`
    );
    expect(parsed.theme).toBe("light");
    expect(parsed[SESSION_COOKIE_NAME]).toBe("abc=123==");
    expect(parsed.broken).toBe("%E0%A4%A");
  });

  it("extracts non-empty session tokens from cookie headers", () => {
    expect(getSessionTokenFromCookies(undefined)).toBeNull();
    expect(getSessionTokenFromCookies(`${SESSION_COOKIE_NAME}=   `)).toBeNull();
    expect(
      getSessionTokenFromCookies(`other=1; ${SESSION_COOKIE_NAME}=tok_12345`)
    ).toBe("tok_12345");
  });

  it("formats HttpOnly SameSite cookies and toggles Secure flag by environment", () => {
    const devCookie = buildSessionCookie("raw-token-abc", {
      secure: false,
      maxAgeSeconds: 3600,
    });
    expect(devCookie).toContain(`${SESSION_COOKIE_NAME}=raw-token-abc`);
    expect(devCookie).toContain("HttpOnly");
    expect(devCookie).toContain("SameSite=Lax");
    expect(devCookie).toContain("Path=/");
    expect(devCookie).toContain("Max-Age=3600");
    expect(devCookie).not.toContain("Secure");

    const prodCookie = buildSessionCookie("raw-token-abc", {
      secure: true,
      maxAgeSeconds: 3600,
    });
    expect(prodCookie).toContain("; Secure");
  });

  it("formats clear cookies with Max-Age=0 and Epoch Expires", () => {
    const clearProd = buildClearSessionCookie({ secure: true });
    expect(clearProd).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(clearProd).toContain("Max-Age=0");
    expect(clearProd).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
    expect(clearProd).toContain("HttpOnly");
    expect(clearProd).toContain("SameSite=Lax");
    expect(clearProd).toContain("Secure");

    const clearDev = buildClearSessionCookie({ secure: false });
    expect(clearDev).not.toContain("Secure");
  });
});

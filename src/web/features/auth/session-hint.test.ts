import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jwtExpiry, mightBeSignedIn, storedAccessToken } from "./session-hint";

const NOW = 1_800_000_000_000; // ms

/** An unsigned JWT-shaped string with the given payload (only the payload is read). */
function jwt(payload: object): string {
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_");
  return `eyJhbGciOiJFUzI1NiJ9.${b64.replace(/=+$/, "")}.sig`;
}

function fakeStorage(entries: Record<string, string>) {
  return {
    getItem: (k: string) => (k in entries ? (entries[k] ?? null) : null),
  };
}

describe("jwtExpiry", () => {
  it("reads exp", () => expect(jwtExpiry(jwt({ exp: 123 }))).toBe(123));
  it("null without exp or for junk", () => {
    expect(jwtExpiry(jwt({ sub: "x" }))).toBeNull();
    expect(jwtExpiry("not-a-jwt")).toBeNull();
    expect(jwtExpiry("a.%%%.c")).toBeNull();
  });
});

describe("storedAccessToken / mightBeSignedIn", () => {
  beforeEach(() => vi.stubGlobal("document", { cookie: "" }));
  afterEach(() => vi.unstubAllGlobals());

  const fresh = jwt({ exp: NOW / 1000 + 3600 });
  const nearlyExpired = jwt({ exp: NOW / 1000 + 30 });

  it("returns a fresh token from the legacy key (stored as JSON)", () => {
    vi.stubGlobal("localStorage", fakeStorage({ "privy:token": JSON.stringify(fresh) }));
    expect(storedAccessToken(NOW)).toBe(fresh);
    expect(mightBeSignedIn()).toBe(true);
  });

  it("prefers the active user's key", () => {
    vi.stubGlobal(
      "localStorage",
      fakeStorage({
        "privy:active-user": JSON.stringify("did:privy:abc"),
        "privy:did:privy:abc:token": JSON.stringify(fresh),
      }),
    );
    expect(storedAccessToken(NOW)).toBe(fresh);
    expect(mightBeSignedIn()).toBe(true);
  });

  it("ignores a token with under a minute left", () => {
    vi.stubGlobal("localStorage", fakeStorage({ "privy:token": JSON.stringify(nearlyExpired) }));
    expect(storedAccessToken(NOW)).toBeNull();
    expect(mightBeSignedIn()).toBe(true); // Privy may still refresh it
  });

  it("signed out: nothing stored", () => {
    vi.stubGlobal("localStorage", fakeStorage({}));
    expect(storedAccessToken(NOW)).toBeNull();
    expect(mightBeSignedIn()).toBe(false);
  });

  it("a refresh token alone means maybe signed in, but no early token", () => {
    vi.stubGlobal("localStorage", fakeStorage({ "privy:refresh_token": JSON.stringify("opaque") }));
    expect(storedAccessToken(NOW)).toBeNull();
    expect(mightBeSignedIn()).toBe(true);
  });

  it("junk values don't throw", () => {
    vi.stubGlobal(
      "localStorage",
      fakeStorage({ "privy:active-user": "{bad", "privy:token": "not json" }),
    );
    expect(storedAccessToken(NOW)).toBeNull();
  });
});

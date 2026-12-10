import { describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); }, notFound: () => { throw new Error("NOTFOUND"); } }));

/* eslint-disable @typescript-eslint/no-explicit-any */
describe("TOTP (RFC 6238)", () => {
  it("matches the RFC test vector and rejects replays, wrong codes and far-off steps", async () => {
    const { totpAt, matchTotp } = await import("@/lib/auth");
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // ASCII "12345678901234567890"
    expect(totpAt(secret, Math.floor(59 / 30))).toBe("287082");
    const now = 59_000;
    expect(matchTotp(secret, "287082", 0, now)).toBe(1);
    expect(matchTotp(secret, "287082", 1, now)).toBeNull(); // same step already used
    expect(matchTotp(secret, "000000", 0, now)).toBeNull();
    expect(matchTotp(secret, "28708", 0, now)).toBeNull();
    expect(matchTotp(secret, "287082", 0, now + 10 * 60_000)).toBeNull();
  });
});

describe("passwords", () => {
  it("hashes with a per-user salt, verifies, and does not accept wrong or missing hashes", async () => {
    const { hashPassword, verifyPassword, passwordProblem } = await import("@/lib/auth");
    const a = hashPassword("correct-horse-battery-1");
    const b = hashPassword("correct-horse-battery-1");
    expect(a).not.toBe(b);
    expect(verifyPassword("correct-horse-battery-1", a)).toBe(true);
    expect(verifyPassword("wrong-password-12345", a)).toBe(false);
    expect(verifyPassword("anything-at-all-123", null)).toBe(false);
    expect(passwordProblem("short")).not.toBeNull();
    expect(passwordProblem("a-long-enough-password")).toBeNull();
  });
});

describe("listing pack CSV", () => {
  it("quotes every cell and neutralises spreadsheet formulas", async () => {
    const { csvCell, safeDir } = await import("@/lib/listing");
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    for (const lead of ["=", "+", "-", "@", "\t", "\r"]) expect(csvCell(`${lead}1+1`).startsWith(`"'`)).toBe(true);
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell(1250)).toBe('"1250"');
    expect(safeDir("../../etc/passwd")).toBe("______etc_passwd");
    expect(safeDir("")).toBe("item");
  });
});

describe("email adapter (Resend)", () => {
  const env = { RESEND_API_KEY: "re_test", EMAIL_FROM: "Bottega <ordini@example.com>" } as any;

  it("is the fake adapter without a key and the real one with a key", async () => {
    const { sender } = await import("@/lib/email");
    expect(sender({} as any).name).toBe("fake");
    expect(sender(env).name).toBe("real");
  });

  it("posts plain text with an idempotency key and auth header, and surfaces provider errors", async () => {
    const { resendSender } = await import("@/lib/email");
    const calls: any[] = [];
    const ok = vi.fn(async (url: any, init: any) => { calls.push([url, init]); return new Response('{"id":"1"}', { status: 200 }); });
    await resendSender(env, ok as any)({ to: "a@example.com", subject: "S", body: "B", idempotencyKey: "outbox-7" });
    expect(calls[0][0]).toBe("https://api.resend.com/emails");
    expect(calls[0][1].headers.Authorization).toBe("Bearer re_test");
    expect(calls[0][1].headers["Idempotency-Key"]).toBe("outbox-7");
    const body = JSON.parse(calls[0][1].body);
    expect(body).toMatchObject({ from: "Bottega <ordini@example.com>", to: ["a@example.com"], subject: "S", text: "B" });
    expect(body.html).toBeUndefined();

    const bad = vi.fn(async () => new Response('{"message":"domain not verified"}', { status: 403 }));
    await expect(resendSender(env, bad as any)({ to: "a@example.com", subject: "S", body: "B", idempotencyKey: "k" })).rejects.toThrow(/Resend 403/);
    await expect(resendSender({ RESEND_API_KEY: "re_test" } as any, ok as any)({ to: "a@example.com", subject: "S", body: "B", idempotencyKey: "k" })).rejects.toThrow(/EMAIL_FROM/);
  });
});

describe("SITE_URL", () => {
  it("is reduced to its origin so a path like /it cannot double the locale in redirects", async () => {
    const { normalizeSiteUrl } = await import("@/lib/site");
    expect(normalizeSiteUrl("https://shop.example.com")).toBe("https://shop.example.com");
    expect(normalizeSiteUrl("https://shop.example.com/")).toBe("https://shop.example.com");
    expect(normalizeSiteUrl("https://shop.example.com/it")).toBe("https://shop.example.com");
    expect(normalizeSiteUrl("https://shop.example.com/it/?x=1#y")).toBe("https://shop.example.com");
    expect(normalizeSiteUrl("shop.example.com/it")).toBe("https://shop.example.com");
    expect(normalizeSiteUrl("")).toBe("http://localhost:3000");
    expect(normalizeSiteUrl(undefined)).toBe("http://localhost:3000");
    expect(normalizeSiteUrl("http://localhost:3000/it")).toBe("http://localhost:3000");
  });
});

describe("order token", () => {
  it("is deterministic per order and nonce, and different otherwise", async () => {
    process.env.ORDER_TOKEN_SECRET = "x".repeat(40);
    const { makeToken, newPublicRef } = await import("@/lib/orders");
    expect(makeToken(1, "a")).toBe(makeToken(1, "a"));
    expect(makeToken(1, "a")).not.toBe(makeToken(2, "a"));
    expect(makeToken(1, "a")).not.toBe(makeToken(1, "b"));
    expect(makeToken(1, "a")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const refs = new Set(Array.from({ length: 200 }, newPublicRef));
    expect(refs.size).toBe(200);
    expect([...refs][0]).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    void crypto;
  });
});

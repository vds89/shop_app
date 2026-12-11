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

describe("legal texts", () => {
  const seller = { name: "Mario Rossi", address: "Via Roma 1, 20100 Milano", vatId: "IT12345678901", email: "info@example.com", phone: "", pec: "", registry: "" };
  const empty = { name: "", address: "", vatId: "", email: "", phone: "", pec: "", registry: "" };

  it("exist in both languages with the same structure, carry the seller identity, and contain no placeholder markers", async () => {
    const { termsDoc, privacyDoc, returnsDoc } = await import("@/lib/legal");
    for (const mk of [
      (l: "it" | "en", s: typeof seller) => termsDoc(l, s, "Casa Bottega"),
      (l: "it" | "en", s: typeof seller) => privacyDoc(l, s, "Casa Bottega"),
      (l: "it" | "en", s: typeof seller) => returnsDoc(l, s, "Casa Bottega", "https://x.example/it/withdrawal"),
    ]) {
      const it = mk("it", seller), en = mk("en", seller);
      expect(it.sections.length).toBe(en.sections.length);
      expect(it.sections.length).toBeGreaterThanOrEqual(6);
      for (const d of [it, en]) {
        const text = d.sections.map((s) => s.h + " " + s.p.join(" ")).join(" ");
        expect(text).not.toMatch(/PENDING|placeholder|segnaposto|demo|lorem/i);
        expect(text).toContain("Mario Rossi");
        expect(text).toContain("info@example.com");
      }
    }
  });

  it("terms and privacy show the tax identifier", async () => {
    const { termsDoc, privacyDoc } = await import("@/lib/legal");
    for (const d of [termsDoc("it", seller, "x"), privacyDoc("en", seller, "x")]) expect(d.sections.map((s) => s.p.join(" ")).join(" ")).toContain("IT12345678901");
  });

  it("never invent seller details when they are not configured", async () => {
    const { termsDoc } = await import("@/lib/legal");
    const text = termsDoc("it", empty, "Casa Bottega").sections.map((s) => s.p.join(" ")).join(" ");
    expect(text).toContain("Venditore: Casa Bottega");
    expect(text).not.toMatch(/Partita IVA|P\.IVA|Via /);
  });

  it("state the 14-day withdrawal period, the guarantee reference and the model form", async () => {
    const { termsDoc, returnsDoc } = await import("@/lib/legal");
    const r = returnsDoc("it", seller, "Casa Bottega", "https://x/it/withdrawal").sections.map((s) => s.h + s.p.join(" ")).join(" ");
    expect(r).toMatch(/14 giorni/);
    expect(r).toMatch(/Modulo tipo di recesso/);
    expect(r).toContain("https://x/it/withdrawal");
    expect(termsDoc("it", seller, "x").sections.map((s) => s.p.join(" ")).join(" ")).toMatch(/articoli 128/);
  });
});

describe("seller", () => {
  it("lists the missing identity fields and cleans values", async () => {
    const { sellerMissing, sellerInfo } = await import("@/lib/seller");
    expect(sellerMissing({} as any)).toEqual(["SELLER_LEGAL_NAME", "SELLER_ADDRESS", "SELLER_VAT_ID", "SELLER_EMAIL"]);
    expect(sellerMissing({ SELLER_LEGAL_NAME: "a", SELLER_ADDRESS: "b", SELLER_VAT_ID: "c", SELLER_EMAIL: "d" } as any)).toEqual([]);
    expect(sellerInfo({ SELLER_LEGAL_NAME: "  Mario  " } as any).name).toBe("Mario");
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

describe("email adapter (SMTP)", () => {
  it("is selected without a Resend key, sends plain text with reply-to, defaults the sender to the SMTP user, and surfaces errors", async () => {
    const { sender, smtpSender } = await import("@/lib/email");
    expect(sender({ SMTP_USER: "a@gmail.com", SMTP_PASSWORD: "x" } as any).name).toBe("real");
    expect(sender({ SMTP_USER: "a@gmail.com" } as any).name).toBe("fake");
    expect(sender({ RESEND_API_KEY: "re_1", SMTP_USER: "a@gmail.com", SMTP_PASSWORD: "x" } as any).name).toBe("real");
    const sent: any[] = [];
    const ok = { sendMail: async (m: any) => void sent.push(m) };
    await smtpSender({ SMTP_USER: "shop@gmail.com", EMAIL_REPLY_TO: "reply@gmail.com" } as any, ok)({ to: "c@example.com", subject: "S", body: "B", idempotencyKey: "k" });
    expect(sent[0]).toMatchObject({ from: "shop@gmail.com", to: "c@example.com", subject: "S", text: "B", replyTo: "reply@gmail.com" });
    expect(sent[0].html).toBeUndefined();
    await smtpSender({ SMTP_USER: "shop@gmail.com", EMAIL_FROM: "Casa Bottega <shop@gmail.com>" } as any, ok)({ to: "c@example.com", subject: "S", body: "B", idempotencyKey: "k" });
    expect(sent[1].from).toBe("Casa Bottega <shop@gmail.com>");
    const bad = { sendMail: async () => { throw new Error("535 bad credentials"); } };
    await expect(smtpSender({ SMTP_USER: "x@gmail.com" } as any, bad)({ to: "c@example.com", subject: "S", body: "B", idempotencyKey: "k" })).rejects.toThrow(/535/);
    await expect(smtpSender({} as any, ok)({ to: "c@example.com", subject: "S", body: "B", idempotencyKey: "k" })).rejects.toThrow(/EMAIL_FROM or SMTP_USER/);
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

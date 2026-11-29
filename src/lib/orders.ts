import "server-only";
import crypto from "node:crypto";
import { siteBase, tokenSecret } from "@/lib/payments/config";

export const TOKEN_DAYS = 180;

const b64 = (b: Buffer) => b.toString("base64url");
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Deterministic from a server secret + per-order nonce, so email links can be rebuilt without storing the token. */
export function makeToken(orderId: number, nonce: string): string {
  const secret = tokenSecret();
  if (!secret) throw new Error("ORDER_TOKEN_SECRET missing");
  return b64(crypto.createHmac("sha256", secret).update(`order:${orderId}:${nonce}`).digest());
}

export function newPublicRef(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function orderLink(o: { id: number; locale: string; token_nonce?: string | null }): string {
  const nonce = (o as { token_nonce?: string }).token_nonce ?? "";
  return `${siteBase()}/${o.locale}/order/${makeToken(o.id, nonce)}`;
}

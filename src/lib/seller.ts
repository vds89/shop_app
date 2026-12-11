/** Seller identity shown on legal pages, the footer and the contact page. Set in the environment, never invented. */
export type Seller = {
  name: string;
  address: string;
  vatId: string;
  email: string;
  phone: string;
  pec: string;
  registry: string;
};

const clean = (v: string | undefined) => (v ?? "").trim().slice(0, 300);

export function sellerInfo(env: NodeJS.ProcessEnv = process.env): Seller {
  return {
    name: clean(env.SELLER_LEGAL_NAME),
    address: clean(env.SELLER_ADDRESS),
    vatId: clean(env.SELLER_VAT_ID),
    email: clean(env.SELLER_EMAIL),
    phone: clean(env.SELLER_PHONE),
    pec: clean(env.SELLER_PEC),
    registry: clean(env.SELLER_REGISTRY),
  };
}

/** Details required before live payments (identity, address, tax id, contact). */
export function sellerMissing(env: NodeJS.ProcessEnv = process.env): string[] {
  const s = sellerInfo(env);
  const missing: string[] = [];
  if (!s.name) missing.push("SELLER_LEGAL_NAME");
  if (!s.address) missing.push("SELLER_ADDRESS");
  if (!s.vatId) missing.push("SELLER_VAT_ID");
  if (!s.email) missing.push("SELLER_EMAIL");
  return missing;
}

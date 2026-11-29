"use client";

import { useState } from "react";
import { useCart } from "@/lib/cart";
import { dictionaries, type Locale } from "@/lib/i18n";
import type { Availability } from "@/data/products";

export function AddToCartButton({
  slug,
  availability,
  oneOff,
  locale,
}: {
  slug: string;
  availability: Availability;
  oneOff: boolean;
  locale: Locale;
}) {
  const t = dictionaries[locale].product;
  const { add } = useCart();
  const [msg, setMsg] = useState("");
  const soldOut = availability === "sold_out";

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="btn w-full sm:w-auto"
        disabled={soldOut}
        onClick={() => {
          add(slug, oneOff ? 1 : 99);
          setMsg(t.added);
        }}
      >
        {t.add}
      </button>
      <p role="status" aria-live="polite" className="min-h-6 text-sm font-medium text-accent">
        {msg}
      </p>
    </div>
  );
}

"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

export type CartLine = { slug: string; qty: number };

const KEY = "casa-bottege-cart-v1";
const listeners = new Set<() => void>();
const EMPTY = "[]";

function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(lines: CartLine[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    // storage unavailable: cart simply does not persist
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function parse(raw: string): CartLine[] {
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (l): l is CartLine =>
        !!l && typeof l.slug === "string" && Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 99,
    );
  } catch {
    return [];
  }
}

export function useCart() {
  const raw = useSyncExternalStore(subscribe, read, () => EMPTY);
  const lines = useMemo(() => parse(raw), [raw]);

  const setQty = useCallback((slug: string, qty: number, max = 99) => {
    const current = parse(read()).filter((l) => l.slug !== slug);
    const q = Math.min(Math.floor(qty), max, 99);
    write(q > 0 ? [...current, { slug, qty: q }] : current);
  }, []);

  const add = useCallback(
    (slug: string, max = 99) => {
      const existing = parse(read()).find((l) => l.slug === slug)?.qty ?? 0;
      setQty(slug, existing + 1, max);
    },
    [setQty],
  );

  const clear = useCallback(() => write([]), []);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  return { lines, count, add, setQty, clear };
}

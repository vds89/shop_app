"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useCart } from "@/lib/cart";

/** Clears the cart after returning from the payment page, and polls while payment is unconfirmed. The redirect itself never marks anything paid. */
export function OrderLive({ pending, clearCart }: { pending: boolean; clearCart: boolean }) {
  const router = useRouter();
  const { clear } = useCart();
  useEffect(() => {
    if (clearCart) clear();
  }, [clearCart, clear]);
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(id);
  }, [pending, router]);
  return null;
}

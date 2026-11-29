import "server-only";
import type { Db } from "@/lib/db";

type Item = { product_id: number; qty: number; reserves: number };
const items = (t: Db, orderId: number) =>
  t.q<Item>("SELECT product_id, qty, reserves FROM order_items WHERE order_id = ?", [orderId]);

/** Atomically reserves free stock. Returns false (and changes nothing) when it is not available. */
export async function reserveOne(t: Db, productId: number, qty: number): Promise<boolean> {
  const n = await t.exec(
    `UPDATE products SET stock_reserved = stock_reserved + ?, updated_at = ?
     WHERE id = ? AND status = 'published' AND availability = 'in_stock' AND stock_on_hand - stock_reserved >= ?`,
    [qty, Date.now(), productId, qty],
  );
  return n === 1;
}

/** held -> released. Idempotent: only the call that flips the state touches stock. */
export async function releaseStock(t: Db, orderId: number): Promise<boolean> {
  const flipped = await t.exec("UPDATE orders SET stock_state = 'released' WHERE id = ? AND stock_state = 'held'", [orderId]);
  if (flipped === 0) return false;
  for (const i of await items(t, orderId)) {
    if (i.reserves) await t.exec("UPDATE products SET stock_reserved = stock_reserved - ? WHERE id = ?", [i.qty, i.product_id]);
  }
  return true;
}

/** held -> consumed (paid). Stock leaves the shelf. */
export async function consumeStock(t: Db, orderId: number): Promise<boolean> {
  const flipped = await t.exec("UPDATE orders SET stock_state = 'consumed' WHERE id = ? AND stock_state = 'held'", [orderId]);
  if (flipped === 0) return false;
  for (const i of await items(t, orderId)) {
    if (i.reserves) {
      await t.exec("UPDATE products SET stock_on_hand = stock_on_hand - ?, stock_reserved = stock_reserved - ? WHERE id = ?", [i.qty, i.qty, i.product_id]);
    }
  }
  return true;
}

/** released -> consumed for a payment that arrived after the reservation was released. False when stock is gone. */
export async function reclaimStock(t: Db, orderId: number): Promise<boolean> {
  const rows = await items(t, orderId);
  for (const i of rows) {
    if (!i.reserves) continue;
    const n = await t.exec(
      "UPDATE products SET stock_on_hand = stock_on_hand - ? WHERE id = ? AND stock_on_hand - stock_reserved >= ?",
      [i.qty, i.product_id, i.qty],
    );
    if (n === 0) throw new Error("stock-unavailable");
  }
  await t.exec("UPDATE orders SET stock_state = 'consumed' WHERE id = ?", [orderId]);
  return true;
}

/** consumed -> returned, after the operator has inspected the goods. */
export async function returnStock(t: Db, orderId: number): Promise<boolean> {
  const flipped = await t.exec("UPDATE orders SET stock_state = 'returned' WHERE id = ? AND stock_state = 'consumed'", [orderId]);
  if (flipped === 0) return false;
  for (const i of await items(t, orderId)) {
    if (i.reserves) await t.exec("UPDATE products SET stock_on_hand = stock_on_hand + ? WHERE id = ?", [i.qty, i.product_id]);
  }
  return true;
}

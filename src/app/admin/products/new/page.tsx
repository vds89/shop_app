import { requireAdmin } from "@/lib/auth";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductForm } from "@/components/admin/ProductForm";

export default async function NewProduct() {
  const user = await requireAdmin();
  return (
    <AdminShell user={user}>
      <h1 className="display mb-6 text-4xl">Nuovo prodotto</h1>
      <p className="mb-6 text-muted">Il prodotto viene creato come bozza. Potrai aggiungere le foto e pubblicarlo dopo.</p>
      <ProductForm
        isNew
        initialValues={{ category: "ceramics", availability: "in_stock", channel: "shop", lead_time_days: "3", low_stock_threshold: "1", initial_stock: "1", weight_g: "0" }}
      />
    </AdminShell>
  );
}

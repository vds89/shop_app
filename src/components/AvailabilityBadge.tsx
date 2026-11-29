import type { Availability } from "@/data/products";
import { dictionaries, type Locale } from "@/lib/i18n";

const styles: Record<Availability, string> = {
  in_stock: "text-[#00574e] bg-[#dff0ec]",
  made_to_order: "text-[#6b4300] bg-[#fae5b9]",
  sold_out: "text-[#8f1f37] bg-[#fadde2]",
};

export function AvailabilityBadge({
  availability,
  locale,
}: {
  availability: Availability;
  locale: Locale;
}) {
  return (
    <span className={`badge ${styles[availability]}`}>
      {dictionaries[locale].availability[availability]}
    </span>
  );
}

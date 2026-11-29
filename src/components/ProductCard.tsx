import Link from "next/link";
import Image from "next/image";
import { AvailabilityBadge } from "./AvailabilityBadge";
import type { Product, ProductCopy } from "@/data/products";
import { dictionaries, formatPrice, type Locale } from "@/lib/i18n";

export function ProductCard({
  product,
  copy,
  locale,
}: {
  product: Product;
  copy: ProductCopy;
  locale: Locale;
}) {
  const t = dictionaries[locale];
  const hasSecond = product.images.length > 1;
  return (
    <article>
      <Link href={`/${locale}/product/${product.slug}`} className="group block no-underline">
        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-papaya">
          <Image
            src={product.images[0]}
            alt={copy.alts[0]}
            width={600}
            height={800}
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            unoptimized
            className="h-full w-full object-cover"
          />
          {hasSecond ? (
            <Image
              src={product.images[1]}
              alt=""
              aria-hidden="true"
              width={600}
              height={800}
              sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
              unoptimized
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
            />
          ) : null}
          <span className="tag-demo absolute left-3 top-3">{t.product.demoLabel}</span>
        </div>
        <div className="px-2 pt-5">
          <h3 className="font-medium leading-snug group-hover:underline">{copy.name}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-muted">{formatPrice(product.priceMinor, locale)}</span>
            <AvailabilityBadge availability={product.availability} locale={locale} />
          </p>
        </div>
      </Link>
    </article>
  );
}

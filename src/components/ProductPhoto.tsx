import Image from "next/image";

export function ProductPhoto({
  src,
  alt,
  sizes,
  priority = false,
  label,
  className = "",
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-papaya ${className}`}>
      {/* Placeholder SVGs are tiny; drop `unoptimized` when real photos are supplied. */}
      <Image
        src={src}
        alt={alt}
        width={600}
        height={800}
        sizes={sizes}
        priority={priority}
        unoptimized
        className="h-full w-full object-cover"
      />
      {label ? <span className="tag-demo absolute left-3 top-3">{label}</span> : null}
    </div>
  );
}

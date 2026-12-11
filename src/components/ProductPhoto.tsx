import Image from "next/image";

export function ProductPhoto({
  src,
  alt,
  sizes,
  priority = false,
  className = "",
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-papaya ${className}`}>
      {/* Served by our own /media route (already resized), so Next image optimisation is skipped. */}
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
    </div>
  );
}

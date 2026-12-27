import { brand } from "@/config/brand";

export default function HomePage() {
  return (
    <>
      <h1 className="type-display text-display">{brand.name}</h1>
      <p className="mt-4 max-w-[66ch] text-ink-2">{brand.tagline}.</p>
    </>
  );
}

import type { Metadata } from "next";
import { BundleCard } from "@/components/catalog/bundle-card";
import { getBundles } from "@/lib/bundles";

export const metadata: Metadata = {
  title: "Bundles",
  description: "Template packs for weddings, businesses, churches and events at a lower combined price.",
};

export default async function BundlesPage() {
  const bundles = await getBundles();
  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-12 sm:px-8">
      <div className="grid gap-2 text-center">
        <h1 className="text-4xl font-medium sm:text-[40px]">Bundles</h1>
        <p className="text-sm text-muted-foreground">Everything for one occasion, for less than buying separately.</p>
      </div>
      {bundles.length === 0 ? (
        <p className="rounded-2xl bg-surface py-16 text-center text-sm text-muted-foreground">No bundles are available right now.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {bundles.map((b) => (
            <li key={b.id}>
              <BundleCard bundle={b} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

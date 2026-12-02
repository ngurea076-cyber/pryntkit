/**
 * Printing price list helpers. The list itself (products, sizes, prices, minimums, bulk discounts and
 * the design fee) is managed in Admin → Printing and loaded from the API.
 */

export interface PrintSize {
  label: string;
  /** KES per item at the smallest quantity. */
  unitPrice: number;
}

export interface PrintItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  sizes: PrintSize[];
  /** Quick-pick quantities. */
  quantities: number[];
  minQuantity: number;
  /** Template category slug for "Explore our design templates" (null: no matching templates). */
  templateCategory: string | null;
  active: boolean;
}

export interface PrintCatalogData {
  items: PrintItem[];
  discounts: { minQuantity: number; percentOff: number }[];
  designFee: number;
}

export type DesignChoice = "own" | "template" | "design";

export const DESIGN_CHOICES: { id: DesignChoice; title: string; description: string }[] = [
  { id: "own", title: "I have my design", description: "A print-ready file (PDF, PNG or JPG). We'll ask for it with your quote." },
  { id: "template", title: "I'll use a PryntKit template", description: "Personalize one of our templates, then send it to print." },
  { id: "design", title: "Design it for me", description: "Our team creates the design from your details." },
];

/** Price for one line: unit price after the best bulk discount for this quantity. */
export function estimate(size: PrintSize, quantity: number, discounts: PrintCatalogData["discounts"]) {
  const discount = [...discounts].sort((a, b) => b.minQuantity - a.minQuantity).find((d) => quantity >= d.minQuantity)?.percentOff ?? 0;
  const unit = Math.round(size.unitPrice * (1 - discount / 100));
  return { unit, discount, printing: unit * quantity };
}

export const ksh = (n: number) => `KSh ${Math.round(n).toLocaleString("en-KE")}`;

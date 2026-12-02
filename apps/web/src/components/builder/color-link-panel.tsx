"use client";

import type { DesignElement } from "@pryntkit/design-schema";
import { Button } from "@pryntkit/ui/components/button";
import { Link2, Unlink } from "lucide-react";
import { useStore } from "zustand";
import type { BuilderStore } from "./builder-store";
import { colorOf, linkedElements, setColor, uniqueColorLink } from "./color-links";

/** Several elements selected: recolour them all at once, and link them so they stay matched. */
export function ColorLinkPanel({ store }: { store: BuilderStore }) {
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedIds = useStore(store, (s) => s.selectedIds);
  const selected = (doc.pages[page]?.elements ?? []).filter((e) => selectedIds.includes(e.id));
  const colourable = selected.filter((e) => colorOf(e) !== null);
  if (colourable.length < 2) return null;

  const colors = [...new Set(colourable.map((e) => colorOf(e)!.toLowerCase()))];
  const links = new Set(colourable.map((e) => e.colorLink));
  const allLinked = links.size === 1 && !links.has(undefined);

  const recolor = (color: string) =>
    store.getState().apply((s) => {
      const ids = new Set(colourable.map((e) => e.id));
      // Elements linked to the selection (even off-selection or on other pages) follow too.
      const linkIds = new Set(colourable.map((e) => e.colorLink).filter(Boolean));
      for (const p of s.doc.pages) p.elements = p.elements.map((e) => (ids.has(e.id) || (e.colorLink && linkIds.has(e.colorLink)) ? setColor(e, color) : e));
      return s;
    }, `recolor:${[...selectedIds].join(",")}`);

  const link = () =>
    store.getState().apply((s) => {
      const id = uniqueColorLink(s.doc);
      const color = colorOf(colourable[0]!)!;
      const ids = new Set(colourable.map((e) => e.id));
      for (const p of s.doc.pages) p.elements = p.elements.map((e) => (ids.has(e.id) ? ({ ...setColor(e, color), colorLink: id } as DesignElement) : e));
      return s;
    });

  const unlink = () =>
    store.getState().apply((s) => {
      const ids = new Set(colourable.map((e) => e.id));
      for (const p of s.doc.pages) p.elements = p.elements.map((e) => (ids.has(e.id) ? ({ ...e, colorLink: undefined } as DesignElement) : e));
      return s;
    });

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <p className="text-sm font-medium">Colour of {colourable.length} elements</p>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Colour of all selected"
          value={colors.length === 1 ? colors[0] : "#000000"}
          onChange={(e) => recolor(e.target.value)}
          className="h-9 w-10 rounded"
        />
        <span className="font-mono text-xs text-muted-foreground">{colors.length === 1 ? colors[0] : `${colors.length} different colours`}</span>
      </div>
      {allLinked ? (
        <Button type="button" size="sm" variant="ghost" onClick={unlink} className="justify-self-start">
          <Unlink /> Unlink colours
        </Button>
      ) : (
        <Button type="button" size="sm" variant="secondary" onClick={link} className="justify-self-start">
          <Link2 /> Link colours
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        {allLinked
          ? "Linked: changing the colour of any of these changes them all, and a customer colour field on one recolours the whole set."
          : "Linking keeps them the same colour from now on (the first element's colour is used)."}
      </p>
    </div>
  );
}

/** Single element: shows its colour link, if any. */
export function ColorLinkNote({ store, el }: { store: BuilderStore; el: DesignElement }) {
  const doc = useStore(store, (s) => s.doc);
  if (!el.colorLink) return null;
  const others = linkedElements(doc, el.colorLink).length - 1;
  return (
    <div className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-xs">
      <span className="flex items-center gap-1.5">
        <Link2 className="size-3.5" aria-hidden /> Colour linked with {others} other {others === 1 ? "element" : "elements"}
      </span>
      <button type="button" className="underline" onClick={() => store.getState().updateElement(el.id, { colorLink: undefined })}>
        Unlink
      </button>
    </div>
  );
}

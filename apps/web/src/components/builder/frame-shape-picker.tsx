"use client";

import type { DesignElement } from "@pryntkit/design-schema";
import { cn } from "@pryntkit/ui/lib/utils";
import { useEffect } from "react";
import type { BuilderStore } from "./builder-store";
import { frameClip, frameShapeKey, previewPath, SHAPES } from "./shape-library";

type ImageEl = Extract<DesignElement, { type: "image" }>;

/** Grid of frame shapes: hovering (or focusing) one previews it on the canvas, clicking applies it. */
export function FrameShapePicker({ store, el }: { store: BuilderStore; el: ImageEl }) {
  const current = frameShapeKey(el.clip);
  const { setPreview, updateElement } = store.getState();
  // Never leave a hover preview behind when the panel goes away.
  useEffect(() => () => setPreview(null), [setPreview, el.id]);

  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">Frame shape · hover to preview, click to use</p>
      <div role="radiogroup" aria-label="Frame shape" className="grid grid-cols-6 gap-1" onMouseLeave={() => setPreview(null)}>
        {SHAPES.map((shape) => {
          const clip = frameClip(shape, el.width, el.height);
          return (
            <button
              key={shape.key}
              type="button"
              role="radio"
              aria-checked={current === shape.key}
              aria-label={shape.label}
              title={shape.label}
              onMouseEnter={() => setPreview({ id: el.id, patch: { clip } })}
              onFocus={() => setPreview({ id: el.id, patch: { clip } })}
              onBlur={() => setPreview(null)}
              onClick={() => {
                setPreview(null);
                updateElement(el.id, { clip: shape.key === "square" ? undefined : clip });
              }}
              className={cn("flex aspect-square items-center justify-center rounded p-1.5", current === shape.key ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-secondary-hover")}
            >
              <svg viewBox="-4 -4 108 108" className="size-full" aria-hidden>
                <path d={previewPath(shape)} fill="currentColor" />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}

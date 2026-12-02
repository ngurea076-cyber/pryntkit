"use client";

import { useEffect } from "react";
import { apiFetch } from "@/lib/api";

/** Records a template view for signed-in users (the API honours their history preference). */
export function RecordView({ templateId }: { templateId: string }) {
  useEffect(() => {
    void apiFetch(`/me/recently-viewed/${templateId}`, { method: "POST" }).catch(() => {
      // History is best-effort and must never break the page.
    });
  }, [templateId]);
  return null;
}

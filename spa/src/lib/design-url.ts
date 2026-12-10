export interface DesignRouteIdentity {
  id: string;
  slug?: string;
}

/** Canonical customer editor route; the UUID stays in API requests, not the browser URL. */
export function designEditPath(design: DesignRouteIdentity): string {
  return `/designs/edit/${encodeURIComponent(design.slug || design.id)}`;
}

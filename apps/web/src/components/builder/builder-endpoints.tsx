"use client";

import { createContext, useContext } from "react";

/**
 * Where the builder saves and finds images. Staff edit marketplace templates; event organizers
 * edit their own private poster templates with the same builder.
 */
export interface BuilderEndpoints {
  /** API base for this template, e.g. "/admin/templates" → /admin/templates/{id}/draft. */
  templateBase: `/${string}`;
  /** API base for the image library. */
  assetsBase: `/${string}`;
  backHref: string;
  backLabel: string;
}

export const STAFF_BUILDER: BuilderEndpoints = {
  templateBase: "/admin/templates",
  assetsBase: "/admin/template-assets",
  backHref: "/admin/templates",
  backLabel: "Templates",
};

export const ORGANIZER_BUILDER: BuilderEndpoints = {
  templateBase: "/organizer/my-templates",
  assetsBase: "/organizer/template-assets",
  backHref: "/dashboard/poster-templates",
  backLabel: "My poster templates",
};

export const BuilderEndpointsContext = createContext<BuilderEndpoints>(STAFF_BUILDER);
export const useBuilderEndpoints = () => useContext(BuilderEndpointsContext);

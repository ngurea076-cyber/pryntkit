import { createAuthClient } from "better-auth/react";
import { adminClient, inferAdditionalFields } from "better-auth/client/plugins";
import { ac, roles } from "./permissions.js";

/**
 * Browser auth client. The API lives on the same origin (Next.js route handler at /api/auth),
 * so no baseURL is required in the browser.
 */
export function createPryntKitAuthClient(baseURL?: string) {
  return createAuthClient({
    ...(baseURL ? { baseURL } : {}),
    plugins: [
      adminClient({ ac, roles }),
      inferAdditionalFields({ user: { phone: { type: "string", required: false }, accountType: { type: "string", required: false } } }),
    ],
  });
}

export type PryntKitAuthClient = ReturnType<typeof createPryntKitAuthClient>;

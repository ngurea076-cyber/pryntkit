import type { NestExpressApplication } from "@nestjs/platform-express";
import helmet from "helmet";

export const API_PREFIX = "api/v1";

/** Shared HTTP configuration for the server and integration tests. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  app.setGlobalPrefix(API_PREFIX);
  // Requests arrive through the Next.js proxy / platform load balancer; trust one hop for client IPs.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  app.useBodyParser("json", { limit: "1mb" });
  app.enableShutdownHooks();
  return app;
}

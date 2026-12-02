import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX, configureApp } from "./app.factory.js";
import { AppModule } from "./app.module.js";
import { loadEnv } from "./config/env.js";

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  // Browser traffic reaches the API through the same-origin Next.js proxy, so CORS stays disabled.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: false, bodyParser: false, rawBody: true });
  configureApp(app);
  await app.listen(env.PORT);
  new Logger("Bootstrap").log(`API listening on :${env.PORT}/${API_PREFIX}`);
}

void bootstrap();

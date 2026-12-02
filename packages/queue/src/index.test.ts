import { describe, expect, it } from "vitest";
import { redisConnectionFromUrl } from "./index.js";

describe("redisConnectionFromUrl", () => {
  it("parses a plain local URL", () => {
    expect(redisConnectionFromUrl("redis://localhost:6379")).toEqual({
      host: "localhost",
      port: 6379,
      maxRetriesPerRequest: null,
    });
  });

  it("parses credentials, database index and TLS", () => {
    expect(redisConnectionFromUrl("rediss://default:p%40ss@cache.example.com:6380/2")).toEqual({
      host: "cache.example.com",
      port: 6380,
      username: "default",
      password: "p@ss",
      db: 2,
      tls: {},
      maxRetriesPerRequest: null,
    });
  });

  it("rejects other protocols", () => {
    expect(() => redisConnectionFromUrl("http://localhost:6379")).toThrow(/protocol/);
  });
});

import { describe, expect, it } from "vitest";
import { createRedisFeatureFlagProvider, type RedisFeatureFlagClient } from "@slopmissle/feature-flags-redis";

describe("Redis feature-flag provider", () => {
  it("shares typed overrides through the provider contract", async () => {
    const values = new Map<string, string>();
    const client: RedisFeatureFlagClient = {
      async get(key) { return values.get(key) ?? null; },
      async set(key, value) { values.set(key, value); return "OK"; },
      async del(key) { return values.delete(key) ? 1 : 0; },
    };
    const first = await createRedisFeatureFlagProvider({ client, prefix: "features" });
    const second = await createRedisFeatureFlagProvider({ client, prefix: "features" });
    await first.set("NewSearch", "production", true);
    expect(await second.get("NewSearch", "production")).toBe(true);
    await second.delete("NewSearch", "production");
    expect(await first.get("NewSearch", "production")).toBeUndefined();
  });

  it.runIf(Boolean(process.env.TEST_REDIS_URL))("is immediately consistent across live Redis clients", async () => {
    const prefix = `flags-live-${Date.now()}`;
    const writer = await createRedisFeatureFlagProvider({ url: process.env.TEST_REDIS_URL!, prefix });
    const reader = await createRedisFeatureFlagProvider({ url: process.env.TEST_REDIS_URL!, prefix });
    try {
      await writer.set("NewSearch", "production", "semantic");
      expect(await reader.get("NewSearch", "production")).toBe("semantic");
      await reader.set("NewSearch", "production", false);
      expect(await writer.get("NewSearch", "production")).toBe(false);
    } finally {
      await writer.delete("NewSearch", "production");
      await writer.close(); await reader.close();
    }
  });
});

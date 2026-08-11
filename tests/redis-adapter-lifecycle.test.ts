import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRedisQueryCacheAdapter } from "@slopmissle/cache-redis";
import { createRedisFeatureFlagProvider } from "@slopmissle/feature-flags-redis";
import { createRedisKeyValueAdapter } from "@slopmissle/key-value-redis";

const client = {
  on: vi.fn(), connect: vi.fn(async () => undefined), destroy: vi.fn(),
  get: vi.fn(async () => null), set: vi.fn(async () => "OK"), del: vi.fn(async () => 1),
  incr: vi.fn(async () => 1), pTTL: vi.fn(async () => -1), eval: vi.fn(async () => ["0", null]),
};
const factory = vi.fn(() => client);

describe("owned Redis adapter lifecycle", () => {
  beforeEach(() => {
    for (const member of Object.values(client)) member.mockClear();
    factory.mockClear();
  });

  it.each([
    ["cache", () => createRedisQueryCacheAdapter({ url: "redis://local", clientFactory: factory })],
    ["features", () => createRedisFeatureFlagProvider({ url: "redis://local", clientFactory: factory })],
    ["key value", () => createRedisKeyValueAdapter({ url: "redis://local", clientFactory: factory })],
  ] as const)("connects, registers default error handling, and destroys owned %s clients", async (_name, create) => {
    const adapter = await create();
    expect(factory).toHaveBeenCalledWith("redis://local");
    expect(client.on).toHaveBeenCalledWith("error", expect.any(Function));
    expect(client.connect).toHaveBeenCalledOnce();
    const handler = client.on.mock.calls[0]?.[1] as ((error: Error) => void) | undefined;
    expect(() => handler?.(new Error("offline"))).not.toThrow();
    await adapter.close();
    await adapter.close();
    expect(client.destroy).toHaveBeenCalledOnce();
  });

  it.each([
    ["cache", () => createRedisQueryCacheAdapter({ url: "redis://local", clientFactory: factory })],
    ["features", () => createRedisFeatureFlagProvider({ url: "redis://local", clientFactory: factory })],
    ["key value", () => createRedisKeyValueAdapter({ url: "redis://local", clientFactory: factory })],
  ] as const)("destroys owned %s clients after connect failure without masking it", async (_name, create) => {
    const primary = new Error("connect failed");
    client.connect.mockRejectedValueOnce(primary);
    client.destroy.mockImplementationOnce(() => { throw new Error("destroy failed"); });
    await expect(create()).rejects.toBe(primary);
    expect(client.destroy).toHaveBeenCalledOnce();
  });

  it("registers a supplied error observer", async () => {
    const onError = vi.fn();
    const adapter = await createRedisKeyValueAdapter({ url: "redis://local", onError, clientFactory: factory });
    expect(client.on).toHaveBeenCalledWith("error", onError);
    await adapter.close();
  });

  it.each([
    () => createRedisQueryCacheAdapter({ url: "redis://local", namespace: "bad prefix", clientFactory: factory }),
    () => createRedisFeatureFlagProvider({ url: "redis://local", prefix: "bad prefix", clientFactory: factory }),
    () => createRedisKeyValueAdapter({ url: "redis://local", prefix: "bad prefix", clientFactory: factory }),
  ])("rejects invalid namespaces before acquiring a client", async (create) => {
    await expect(create()).rejects.toThrow("Invalid Redis");
    expect(factory).not.toHaveBeenCalled();
  });
});

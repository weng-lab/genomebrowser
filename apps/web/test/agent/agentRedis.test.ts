import { afterEach, describe, expect, it, vi } from "vitest";
import { countingProxy } from "../redisProxy";
import {
  issueCommandCredential,
  readCommandCredential,
} from "../../features/mcp/server/credential";
import { testRedisUrl } from "../redis";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe.skipIf(!testRedisUrl)("agent access Redis", () => {
  it("reuses one connection across credential reads, and reconnects once it closes", async () => {
    const proxy = await countingProxy(testRedisUrl!);
    try {
      vi.stubEnv("REDIS_URL", proxy.url);
      vi.stubEnv("VERCEL_DEPLOYMENT_ID", `test-${crypto.randomUUID()}`);
      const { token } = await issueCommandCredential("user_alice", crypto.randomUUID());
      for (let read = 0; read < 3; read++) {
        expect(await readCommandCredential(token)).toMatchObject({ userId: "user_alice" });
      }
      expect(proxy.connections()).toBe(1);

      proxy.cut();
      await vi.waitFor(async () =>
        expect(await readCommandCredential(token)).toMatchObject({ userId: "user_alice" }),
      );
      expect(proxy.connections()).toBe(2);
    } finally {
      await proxy.close();
    }
  });
});

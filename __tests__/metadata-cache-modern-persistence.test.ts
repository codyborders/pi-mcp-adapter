// Verifies that adapter persistence defaults modern metadata to private.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { updateMetadataCache } from "../init.ts";
import { computeServerHash, loadMetadataCache, saveMetadataCache } from "../metadata-cache.ts";

const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
let agentDir: string;

beforeEach(() => {
  agentDir = mkdtempSync(join(tmpdir(), "pi-mcp-modern-cache-"));
  process.env.PI_CODING_AGENT_DIR = agentDir;
});

afterEach(() => {
  if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  rmSync(agentDir, { recursive: true, force: true });
});

describe("modern metadata persistence", () => {
  it("persists public modern metadata until the server expiry", () => {
    const expiresAt = Date.now() + 60_000;
    const connection = {
      status: "connected",
      protocolEra: "modern",
      metadataCachePolicy: { status: "public", expiresAt },
      tools: [],
      resources: [],
      prompts: [],
      promptDiscoveryFailed: false,
    };
    const state = {
      manager: { getConnection: () => connection },
      config: { mcpServers: { demo: { command: "node" } } },
    };

    updateMetadataCache(state as never, "demo");

    expect(loadMetadataCache()?.servers.demo).toMatchObject({
      protocolEra: "modern",
      cacheScope: "public",
      expiresAt,
    });
  });

  it("does not persist metadata without an explicit public cache hint", () => {
    const connection = {
      status: "connected",
      protocolEra: "modern",
      tools: [],
      resources: [],
      prompts: [],
      promptDiscoveryFailed: false,
    };
    const state = {
      manager: { getConnection: () => connection },
      config: { mcpServers: { demo: { command: "node" } } },
    };

    updateMetadataCache(state as never, "demo");

    expect(loadMetadataCache()?.servers.demo).toBeUndefined();
  });

  it("does not preserve stale resources after an empty modern result", () => {
    const definition = { command: "node" };
    saveMetadataCache({
      version: 1,
      servers: {
        demo: {
          configHash: computeServerHash(definition),
          protocolEra: "modern",
          cacheScope: "public",
          expiresAt: Date.now() + 60_000,
          tools: [],
          resources: [{ uri: "ui://stale", name: "Stale" }],
          cachedAt: Date.now(),
        },
      },
    });
    const connection = {
      status: "connected",
      protocolEra: "modern",
      metadataCachePolicy: { status: "public", expiresAt: Date.now() + 60_000 },
      tools: [],
      resources: [],
      prompts: [],
      promptDiscoveryFailed: false,
    };
    const state = {
      manager: { getConnection: () => connection },
      config: { mcpServers: { demo: definition } },
    };

    updateMetadataCache(state as never, "demo");

    expect(loadMetadataCache()?.servers.demo.resources).toEqual([]);
  });

  it("keeps the prior modern snapshot unchanged after incomplete discovery", () => {
    const definition = { command: "node" };
    const expiresAt = Date.now() + 60_000;
    saveMetadataCache({
      version: 1,
      servers: {
        demo: {
          configHash: computeServerHash(definition),
          protocolEra: "modern",
          cacheScope: "public",
          expiresAt,
          tools: [{ name: "cached-tool" }],
          resources: [],
          prompts: [{ name: "cached-prompt" }],
          cachedAt: Date.now(),
        },
      },
    });
    const connection = {
      status: "connected",
      protocolEra: "modern",
      metadataCachePolicy: { status: "incomplete" },
      tools: [{ name: "fresh-tool" }],
      resources: [],
      prompts: [],
      promptDiscoveryFailed: true,
    };
    const state = {
      manager: { getConnection: () => connection },
      config: { mcpServers: { demo: definition } },
    };

    updateMetadataCache(state as never, "demo");

    expect(loadMetadataCache()?.servers.demo).toMatchObject({
      expiresAt,
      tools: [{ name: "cached-tool" }],
      prompts: [{ name: "cached-prompt" }],
    });
  });
});

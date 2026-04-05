import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

let projectDir = "";

beforeEach(async () => {
  projectDir = await fs.mkdtemp(path.join(os.tmpdir(), "s2ym-test-"));
  process.chdir(projectDir);
  const { initStorage } = await import("../src/storage.js");
  await initStorage();
});

afterEach(async () => {
  await fs.rm(projectDir, { recursive: true, force: true });
});

describe("storage", () => {
  it("saves and lists resume entries", async () => {
    const { listResumeEntries, saveTransferState } = await import("../src/storage.js");
    await saveTransferState("playlist-1", {
      kind: "playlist",
      sourceId: "playlist-1",
      sourceName: "Road Trip",
      targetPlaylistId: "yt-1",
      processed: 2,
      total: 10,
      addedVideoIds: ["a"],
      skippedVideoIds: [],
      notFound: [],
      startedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T01:00:00.000Z"
    });

    const entries = await listResumeEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe("playlist-1");
    expect(entries[0]?.label).toContain("Road Trip");
  });
});

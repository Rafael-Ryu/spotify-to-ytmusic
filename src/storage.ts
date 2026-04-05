import fs from "node:fs/promises";
import path from "node:path";
import { defaults, paths } from "./paths.js";
import { ensureDir, readJsonFile, writeJsonFile } from "./fs-utils.js";
import type {
  AppConfig,
  CacheEntry,
  ResumeEntry,
  SpotifyTokens,
  TransferState
} from "./types.js";

type SongCache = Record<string, CacheEntry>;

export async function initStorage(): Promise<void> {
  await Promise.all([
    ensureDir(paths.appRoot),
    ensureDir(paths.stateDir),
    ensureDir(paths.reportsDir)
  ]);
}

export async function readConfig(): Promise<AppConfig> {
  return (await readJsonFile<AppConfig>(paths.config)) ?? {};
}

export async function writeConfig(config: AppConfig): Promise<void> {
  await writeJsonFile(paths.config, config);
}

export async function readSpotifyTokens(): Promise<SpotifyTokens | null> {
  return readJsonFile<SpotifyTokens>(paths.spotifyTokens);
}

export async function writeSpotifyTokens(tokens: SpotifyTokens): Promise<void> {
  await writeJsonFile(paths.spotifyTokens, tokens);
}

export async function readSongCache(): Promise<SongCache> {
  return (await readJsonFile<SongCache>(paths.cache)) ?? {};
}

export async function writeSongCache(cache: SongCache): Promise<void> {
  await writeJsonFile(paths.cache, cache);
}

export async function upsertSongCache(key: string, entry: CacheEntry): Promise<void> {
  const cache = await readSongCache();
  cache[key] = entry;
  await writeJsonFile(paths.cache, cache);
}

function statePath(id: string): string {
  return path.join(paths.stateDir, `${defaults.stateFilePrefix}-${id}.json`);
}

export async function saveTransferState(id: string, state: TransferState): Promise<void> {
  await writeJsonFile(statePath(id), state);
}

export async function readTransferState(id: string): Promise<TransferState | null> {
  return readJsonFile<TransferState>(statePath(id));
}

export async function deleteTransferState(id: string): Promise<void> {
  try {
    await fs.unlink(statePath(id));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

export async function listResumeEntries(): Promise<ResumeEntry[]> {
  await ensureDir(paths.stateDir);
  const entries = await fs.readdir(paths.stateDir);
  const result: ResumeEntry[] = [];

  for (const entry of entries) {
    if (!entry.startsWith(`${defaults.stateFilePrefix}-`) || !entry.endsWith(".json")) {
      continue;
    }
    const filePath = path.join(paths.stateDir, entry);
    const content = await readJsonFile<TransferState>(filePath);
    if (!content) {
      continue;
    }
    result.push({
      id: entry.slice(`${defaults.stateFilePrefix}-`.length, -".json".length),
      kind: content.kind,
      label:
        content.kind === "artists"
          ? "Followed artists"
          : `${content.kind === "liked" ? "Liked songs" : "Playlist"}: ${content.sourceName}`,
      updatedAt: content.updatedAt
    });
  }

  return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function writeReport(fileName: string, report: unknown): Promise<string> {
  const filePath = path.join(paths.reportsDir, fileName);
  await writeJsonFile(filePath, report);
  return filePath;
}

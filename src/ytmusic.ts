import { spawn } from "node:child_process";
import type { FollowedArtist, TrackSearchCandidate } from "./types.js";

interface BridgeRequest {
  action: string;
  payload?: Record<string, unknown>;
}

interface BridgeResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

function runBridge<T>(request: BridgeRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", ["scripts/ytmusic_bridge.py"], {
      stdio: ["pipe", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `ytmusic bridge exited with code ${code}`));
        return;
      }
      const response = JSON.parse(stdout) as BridgeResponse<T>;
      if (!response.ok) {
        reject(new Error(response.error ?? "Unknown ytmusic bridge error"));
        return;
      }
      resolve(response.data as T);
    });

    child.stdin.write(JSON.stringify(request));
    child.stdin.end();
  });
}

export async function validateHeaders(headersPath: string): Promise<{ ok: true }> {
  return runBridge<{ ok: true }>({ action: "validate_headers", payload: { headersPath } });
}

export async function searchTrack(
  headersPath: string,
  query: string
): Promise<TrackSearchCandidate[]> {
  return runBridge<TrackSearchCandidate[]>({
    action: "search_track",
    payload: { headersPath, query }
  });
}

export async function searchTrackByIsrc(
  headersPath: string,
  isrc: string
): Promise<TrackSearchCandidate[]> {
  return runBridge<TrackSearchCandidate[]>({
    action: "search_track_by_isrc",
    payload: { headersPath, isrc }
  });
}

export async function listPlaylists(headersPath: string): Promise<Array<{ id: string; title: string }>> {
  return runBridge<Array<{ id: string; title: string }>>({
    action: "list_playlists",
    payload: { headersPath }
  });
}

export async function createPlaylist(
  headersPath: string,
  title: string,
  description: string
): Promise<string> {
  return runBridge<string>({
    action: "create_playlist",
    payload: { headersPath, title, description }
  });
}

export async function getPlaylistVideoIds(headersPath: string, playlistId: string): Promise<string[]> {
  return runBridge<string[]>({
    action: "get_playlist_video_ids",
    payload: { headersPath, playlistId }
  });
}

export async function addPlaylistItems(
  headersPath: string,
  playlistId: string,
  videoIds: string[]
): Promise<string[]> {
  return runBridge<string[]>({
    action: "add_playlist_items",
    payload: { headersPath, playlistId, videoIds }
  });
}

export async function searchArtist(
  headersPath: string,
  name: string
): Promise<Array<{ browseId: string; name: string }>> {
  return runBridge<Array<{ browseId: string; name: string }>>({
    action: "search_artist",
    payload: { headersPath, name }
  });
}

export async function followArtist(headersPath: string, channelId: string): Promise<{ ok: true }> {
  return runBridge<{ ok: true }>({
    action: "follow_artist",
    payload: { headersPath, channelId }
  });
}

export async function createOrFindPlaylist(
  headersPath: string,
  title: string,
  description = "Imported from Spotify"
): Promise<{ playlistId: string; existed: boolean }> {
  const playlists = await listPlaylists(headersPath);
  const existing = playlists.find((playlist) => playlist.title === title);
  if (existing) {
    return { playlistId: existing.id, existed: true };
  }
  const playlistId = await createPlaylist(headersPath, title, description);
  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  await sleep(3000);
 
  return { playlistId, existed: false };
}

export function artistMatchesName(artist: FollowedArtist, candidates: Array<{ browseId: string; name: string }>) {
  const normalized = artist.name.trim().toLowerCase();
  return candidates.find((candidate) => candidate.name.trim().toLowerCase() === normalized) ?? null;
}

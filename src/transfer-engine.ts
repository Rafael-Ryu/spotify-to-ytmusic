import { defaults } from "./paths.js";
import { cacheKeyForTrack, chooseBestMatch } from "./matcher.js";
import {
  deleteTransferState,
  readConfig,
  readSongCache,
  readTransferState,
  saveTransferState,
  writeSongCache,
  writeReport
} from "./storage.js";
import { getFollowedArtists, getLikedSongs, getSpotifyPlaylistTracks, listSpotifyPlaylists } from "./spotify.js";
import type {
  ArtistTransferState,
  FollowedArtist,
  MigrationReport,
  PlaylistTransferState,
  SpotifyPlaylist,
  SpotifyTrack,
  TransferState,
  TrackSearchCandidate
} from "./types.js";
import {
  addPlaylistItems,
  artistMatchesName,
  createOrFindPlaylist,
  followArtist,
  getPlaylistVideoIds,
  searchArtist,
  searchTrack,
  searchTrackByIsrc
} from "./ytmusic.js";

function nowIso(): string {
  return new Date().toISOString();
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

function makeTrackQuery(track: SpotifyTrack): string {
  return `${track.name} ${track.artists.join(" ")}`;
}

function logProgress(label: string, processed: number, total: number): void {
  console.log(`[${label}] ${processed}/${total}`);
}

async function resolveTrackCandidate(
  headersPath: string,
  track: SpotifyTrack,
  cache: Awaited<ReturnType<typeof readSongCache>>
): Promise<TrackSearchCandidate | null> {
  const key = cacheKeyForTrack(track);
  const cached = cache[key];
  if (cached) {
    return cached.match?.candidate ?? null;
  }

  let candidates: TrackSearchCandidate[] = [];
  if (track.isrc) {
    candidates = await searchTrackByIsrc(headersPath, track.isrc);
  }
  if (candidates.length === 0) {
    candidates = await searchTrack(headersPath, makeTrackQuery(track));
  }

  const match = chooseBestMatch(track, candidates);
  cache[key] = {
    track,
    match: match.candidate ? match : null,
    updatedAt: nowIso()
  };
  return match.candidate;
}

async function getHeadersPath(): Promise<string> {
  const config = await readConfig();
  if (!config.ytmusic?.headersPath) {
    throw new Error("YouTube Music headers are not configured. Run `s2ym auth ytmusic` first.");
  }
  return config.ytmusic.headersPath;
}

function buildPlaylistReport(state: PlaylistTransferState): MigrationReport {
  return {
    kind: state.kind,
    sourceName: state.sourceName,
    total: state.total,
    processed: state.processed,
    added: state.addedVideoIds.length,
    skipped: state.skippedVideoIds.length,
    notFound: state.notFound.map((track) => ({ name: track.name, artists: track.artists })),
    startedAt: state.startedAt,
    finishedAt: nowIso()
  };
}

function buildArtistReport(state: ArtistTransferState): MigrationReport {
  return {
    kind: state.kind,
    sourceName: "Spotify Followed Artists",
    total: state.total,
    processed: state.processed,
    added: state.followed.length,
    skipped: 0,
    notFound: state.notFound.map((artist) => ({ name: artist.name })),
    startedAt: state.startedAt,
    finishedAt: nowIso()
  };
}

async function flushPlaylistBatch(
  headersPath: string,
  playlistId: string,
  buffer: string[]
): Promise<void> {
  if (buffer.length === 0) {
    return;
  }
  await addPlaylistItems(headersPath, playlistId, buffer);
  buffer.length = 0;
}

export async function importPlaylist(
  playlist: SpotifyPlaylist,
  options?: { resumeId?: string }
): Promise<string> {
  if (playlist.totalTracks === 0) {
    throw new Error(
      `Spotify reports playlist '${playlist.name}' as having 0 readable tracks, so there is nothing to import.`
    );
  }

  const headersPath = await getHeadersPath();
  const stateId = options?.resumeId ?? `playlist-${playlist.id}`;
  const existingState = (await readTransferState(stateId)) as PlaylistTransferState | null;
  const tracks = await getSpotifyPlaylistTracks(playlist.id);
  const cache = await readSongCache();
  const { playlistId } = existingState
    ? { playlistId: existingState.targetPlaylistId }
    : await createOrFindPlaylist(headersPath, playlist.name.slice(0, 150), playlist.description ?? "");

  const existingVideoIds = new Set(await getPlaylistVideoIds(headersPath, playlistId));
  const state: PlaylistTransferState =
    existingState ?? {
      kind: "playlist",
      sourceId: playlist.id,
      sourceName: playlist.name,
      targetPlaylistId: playlistId,
      processed: 0,
      total: tracks.length,
      addedVideoIds: [],
      skippedVideoIds: [],
      notFound: [],
      startedAt: nowIso(),
      updatedAt: nowIso()
    };

  const pendingAdds: string[] = [];
  console.log(`Importing playlist '${playlist.name}' (${tracks.length} tracks)`);

  for (let index = state.processed; index < tracks.length; index += 1) {
    const track = tracks[index];
    const candidate = await resolveTrackCandidate(headersPath, track, cache);
    if (!candidate) {
      state.notFound.push(track);
    } else if (existingVideoIds.has(candidate.videoId)) {
      state.skippedVideoIds.push(candidate.videoId);
    } else {
      existingVideoIds.add(candidate.videoId);
      state.addedVideoIds.push(candidate.videoId);
      pendingAdds.push(candidate.videoId);
    }

    state.processed = index + 1;
    state.total = tracks.length;
    state.updatedAt = nowIso();

    if (pendingAdds.length >= defaults.batchSize) {
      await flushPlaylistBatch(headersPath, playlistId, pendingAdds);
    }

    if (state.processed === 1 || state.processed % 25 === 0 || state.processed === tracks.length) {
      logProgress(playlist.name, state.processed, tracks.length);
      await writeSongCache(cache);
    }

    await saveTransferState(stateId, state);
  }

  await writeSongCache(cache);
  await flushPlaylistBatch(headersPath, playlistId, pendingAdds);
  const report = buildPlaylistReport(state);
  const reportPath = await writeReport(`${slugify(state.sourceName)}-${Date.now()}.json`, report);
  await deleteTransferState(stateId);
  return reportPath;
}

export async function importLikedSongs(options?: { resumeId?: string }): Promise<string> {
  const headersPath = await getHeadersPath();
  const stateId = options?.resumeId ?? "liked-songs";
  const existingState = (await readTransferState(stateId)) as PlaylistTransferState | null;
  const tracks = await getLikedSongs();
  const cache = await readSongCache();
  const { playlistId } = existingState
    ? { playlistId: existingState.targetPlaylistId }
    : await createOrFindPlaylist(headersPath, defaults.likedPlaylistName, "Imported from Spotify liked songs");

  const existingVideoIds = new Set(await getPlaylistVideoIds(headersPath, playlistId));
  const state: PlaylistTransferState =
    existingState ?? {
      kind: "liked",
      sourceId: "liked-songs",
      sourceName: defaults.likedPlaylistName,
      targetPlaylistId: playlistId,
      processed: 0,
      total: tracks.length,
      addedVideoIds: [],
      skippedVideoIds: [],
      notFound: [],
      startedAt: nowIso(),
      updatedAt: nowIso()
    };

  const pendingAdds: string[] = [];
  console.log(`Importing liked songs (${tracks.length} tracks)`);

  for (let index = state.processed; index < tracks.length; index += 1) {
    const track = tracks[index];
    const candidate = await resolveTrackCandidate(headersPath, track, cache);
    if (!candidate) {
      state.notFound.push(track);
    } else if (existingVideoIds.has(candidate.videoId)) {
      state.skippedVideoIds.push(candidate.videoId);
    } else {
      existingVideoIds.add(candidate.videoId);
      state.addedVideoIds.push(candidate.videoId);
      pendingAdds.push(candidate.videoId);
    }

    state.processed = index + 1;
    state.total = tracks.length;
    state.updatedAt = nowIso();

    if (pendingAdds.length >= defaults.batchSize) {
      await flushPlaylistBatch(headersPath, playlistId, pendingAdds);
    }

    if (state.processed === 1 || state.processed % 25 === 0 || state.processed === tracks.length) {
      logProgress("liked songs", state.processed, tracks.length);
      await writeSongCache(cache);
    }

    await saveTransferState(stateId, state);
  }

  await writeSongCache(cache);
  await flushPlaylistBatch(headersPath, playlistId, pendingAdds);
  const report = buildPlaylistReport(state);
  const reportPath = await writeReport(`liked-songs-${Date.now()}.json`, report);
  await deleteTransferState(stateId);
  return reportPath;
}

async function getArtistsToProcess(stateId: string, existingState: ArtistTransferState | null): Promise<{
  artists: FollowedArtist[];
  state: ArtistTransferState;
}> {
  const artists = await getFollowedArtists();
  const state: ArtistTransferState =
    existingState ?? {
      kind: "artists",
      sourceId: "followed-artists",
      processed: 0,
      total: artists.length,
      followed: [],
      notFound: [],
      startedAt: nowIso(),
      updatedAt: nowIso()
    };
  state.total = artists.length;
  await saveTransferState(stateId, state);
  return { artists, state };
}

export async function importFollowedArtists(options?: { resumeId?: string }): Promise<string> {
  const headersPath = await getHeadersPath();
  const stateId = options?.resumeId ?? "followed-artists";
  const existingState = (await readTransferState(stateId)) as ArtistTransferState | null;
  const { artists, state } = await getArtistsToProcess(stateId, existingState);

  for (let index = state.processed; index < artists.length; index += 1) {
    const artist = artists[index];
    const candidates = await searchArtist(headersPath, artist.name);
    const match = artistMatchesName(artist, candidates);
    if (!match) {
      state.notFound.push(artist);
    } else {
      await followArtist(headersPath, match.browseId);
      state.followed.push(match.browseId);
    }

    state.processed = index + 1;
    state.updatedAt = nowIso();
    await saveTransferState(stateId, state);
  }

  const report = buildArtistReport(state);
  const reportPath = await writeReport(`followed-artists-${Date.now()}.json`, report);
  await deleteTransferState(stateId);
  return reportPath;
}

export async function importAllPlaylists(): Promise<string[]> {
  const playlists = await listSpotifyPlaylists();
  const reports: string[] = [];
  for (const playlist of playlists) {
    if (playlist.totalTracks === 0) {
      console.warn(`Skipping '${playlist.name}' because Spotify reports 0 readable tracks.`);
      continue;
    }
    try {
      reports.push(await importPlaylist(playlist));
    } catch (error) {
      console.warn(error instanceof Error ? error.message : String(error));
    }
  }
  return reports;
}

export async function listSpotifyPlaylistsForSelection(): Promise<SpotifyPlaylist[]> {
  return listSpotifyPlaylists();
}

export async function resumeTransfer(id: string): Promise<string> {
  const state = await readTransferState(id);
  if (!state) {
    throw new Error(`No saved transfer state found for '${id}'.`);
  }

  if (state.kind === "artists") {
    return importFollowedArtists({ resumeId: id });
  }
  if (state.kind === "liked") {
    return importLikedSongs({ resumeId: id });
  }

  const playlists = await listSpotifyPlaylists();
  const playlist = playlists.find((item) => item.id === state.sourceId);
  if (!playlist) {
    throw new Error(`Spotify playlist '${state.sourceId}' is no longer available.`);
  }
  return importPlaylist(playlist, { resumeId: id });
}

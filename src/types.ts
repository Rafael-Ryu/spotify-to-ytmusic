export type JsonMap = Record<string, unknown>;

export interface SpotifyTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope: string;
}

export interface SpotifyUserProfile {
  id: string;
  display_name?: string;
  country?: string;
}

export interface SpotifyCredentials {
  clientId: string;
  redirectUri: string;
}

export interface YtMusicHeadersConfig {
  headersPath: string;
}

export interface AppConfig {
  spotify?: SpotifyCredentials;
  ytmusic?: YtMusicHeadersConfig;
}

export interface SpotifyTrack {
  spotifyId: string;
  name: string;
  artists: string[];
  album?: string;
  isrc?: string;
  durationMs?: number;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description?: string;
  totalTracks: number;
  ownerName?: string;
}

export interface FollowedArtist {
  spotifyId: string;
  name: string;
}

export interface TrackSearchCandidate {
  videoId: string;
  title: string;
  artists: string[];
  durationSeconds?: number;
  album?: string;
}

export interface MatchResult {
  candidate: TrackSearchCandidate | null;
  score: number;
  reason: string;
}

export interface CacheEntry {
  track: SpotifyTrack;
  match: MatchResult | null;
  updatedAt: string;
}

export interface PlaylistTransferState {
  kind: "playlist" | "liked";
  sourceId: string;
  sourceName: string;
  targetPlaylistId: string;
  processed: number;
  total: number;
  addedVideoIds: string[];
  skippedVideoIds: string[];
  notFound: SpotifyTrack[];
  startedAt: string;
  updatedAt: string;
}

export interface ArtistTransferState {
  kind: "artists";
  sourceId: "followed-artists";
  processed: number;
  total: number;
  followed: string[];
  notFound: FollowedArtist[];
  startedAt: string;
  updatedAt: string;
}

export type TransferState = PlaylistTransferState | ArtistTransferState;

export interface MigrationReport {
  kind: TransferState["kind"];
  sourceName: string;
  total: number;
  processed: number;
  added: number;
  skipped: number;
  notFound: Array<{ name: string; artists?: string[] }>;
  startedAt: string;
  finishedAt: string;
}

export interface ResumeEntry {
  id: string;
  kind: TransferState["kind"];
  label: string;
  updatedAt: string;
}

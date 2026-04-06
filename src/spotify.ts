import crypto from "node:crypto";
import http from "node:http";
import { URL } from "node:url";
import { defaults } from "./paths.js";
import { readConfig, readSpotifyTokens, writeConfig, writeSpotifyTokens } from "./storage.js";
import type {
  FollowedArtist,
  SpotifyCredentials,
  SpotifyPlaylist,
  SpotifyTokens,
  SpotifyTrack,
  SpotifyUserProfile
} from "./types.js";

const spotifyApiBase = "https://api.spotify.com/v1";
const accountsBase = "https://accounts.spotify.com";

export function parseSpotifyPlaylistId(input: string): string {
  // Spotify URI: spotify:playlist:<id>
  const uriMatch = input.match(/^spotify:playlist:([A-Za-z0-9]+)$/);
  if (uriMatch) return uriMatch[1];

  // URL: https://open.spotify.com/playlist/<id>
  try {
    const url = new URL(input);
    if (url.hostname === "open.spotify.com") {
      const match = url.pathname.match(/^\/playlist\/([A-Za-z0-9]+)\/?$/);
      if (match) return match[1];
    }
  } catch {
    // not a URL — fall through
  }

  // Raw ID or anything else: return as-is
  return input;
}

const defaultScopes = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-read-private",
  "user-library-read",
  "user-follow-read"
].join(" ");

function createVerifier(): string {
  return crypto.randomBytes(64).toString("base64url");
}

function createChallenge(verifier: string): string {
  return crypto.createHash("sha256").update(verifier).digest("base64url");
}

async function waitForOAuthCallback(redirectUri: string): Promise<string> {
  const callbackUrl = new URL(redirectUri);
  const hostname = callbackUrl.hostname;
  const port = Number(callbackUrl.port);
  const pathname = callbackUrl.pathname;

  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const requestUrl = new URL(request.url ?? "/", redirectUri);
      if (requestUrl.pathname !== pathname) {
        response.statusCode = 404;
        response.end("Not found");
        return;
      }

      const code = requestUrl.searchParams.get("code");
      const error = requestUrl.searchParams.get("error");
      response.setHeader("content-type", "text/plain; charset=utf-8");

      if (error) {
        response.statusCode = 400;
        response.end(`Spotify authorization failed: ${error}`);
        server.close();
        reject(new Error(`Spotify authorization failed: ${error}`));
        return;
      }

      if (!code) {
        response.statusCode = 400;
        response.end("Missing authorization code");
        server.close();
        reject(new Error("Spotify callback did not contain code"));
        return;
      }

      response.end("Spotify authorization completed. Return to the terminal.");
      server.close();
      resolve(code);
    });

    server.listen(port, hostname);
    server.on("error", reject);
  });
}

export function buildSpotifyAuthorizationUrl(credentials: SpotifyCredentials): {
  url: string;
  verifier: string;
  state: string;
} {
  const verifier = createVerifier();
  const challenge = createChallenge(verifier);
  const state = crypto.randomBytes(18).toString("base64url");
  const url = new URL(`${accountsBase}/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", credentials.clientId);
  url.searchParams.set("scope", defaultScopes);
  url.searchParams.set("redirect_uri", credentials.redirectUri);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("state", state);
  return { url: url.toString(), verifier, state };
}

async function exchangeCodeForTokens(
  credentials: SpotifyCredentials,
  code: string,
  verifier: string
): Promise<SpotifyTokens> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: credentials.redirectUri,
    client_id: credentials.clientId,
    code_verifier: verifier
  });

  const response = await fetch(`${accountsBase}/api/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    throw new Error(`Spotify token exchange failed: ${response.status} ${await response.text()}`);
  }

  const payload = (await response.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
  };

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt: Date.now() + payload.expires_in * 1000,
    scope: payload.scope
  };
}

async function refreshSpotifyTokens(
  credentials: SpotifyCredentials,
  tokens: SpotifyTokens
): Promise<SpotifyTokens> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
    client_id: credentials.clientId
  });

  const response = await fetch(`${accountsBase}/api/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    throw new Error(`Spotify token refresh failed: ${response.status} ${await response.text()}`);
  }

  const payload = (await response.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
    refresh_token?: string;
  };

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + payload.expires_in * 1000,
    scope: payload.scope ?? tokens.scope
  };
}

async function getValidTokens(): Promise<SpotifyTokens> {
  const config = await readConfig();
  if (!config.spotify) {
    throw new Error("Spotify is not configured. Run `s2ym auth spotify` first.");
  }

  const tokens = await readSpotifyTokens();
  if (!tokens) {
    throw new Error("Spotify is not authenticated. Run `s2ym auth spotify` first.");
  }

  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens;
  }

  const refreshed = await refreshSpotifyTokens(config.spotify, tokens);
  await writeSpotifyTokens(refreshed);
  return refreshed;
}

async function spotifyRequest<T>(path: string): Promise<T> {
  const tokens = await getValidTokens();
  const response = await fetch(`${spotifyApiBase}${path}`, {
    headers: {
      authorization: `Bearer ${tokens.accessToken}`
    }
  });

  if (!response.ok) {
    throw new Error(`Spotify API request failed (${response.status}): ${await response.text()}`);
  }

  return (await response.json()) as T;
}

export async function spotifyRequestRaw<T>(path: string): Promise<T> {
  return spotifyRequest<T>(path);
}

export async function getSpotifyProfile(): Promise<SpotifyUserProfile> {
  return spotifyRequest<SpotifyUserProfile>("/me");
}

async function withUserMarket(path: string): Promise<string> {
  const separator = path.includes("?") ? "&" : "?";
  try {
    const profile = await getSpotifyProfile();
    if (profile.country) {
      return `${path}${separator}market=${encodeURIComponent(profile.country)}`;
    }
  } catch {
    return path;
  }
  return path;
}

async function collectPaginated<T>(
  initialPath: string,
  extractor: (payload: any) => { items: T[]; next: string | null }
): Promise<T[]> {
  let nextPath: string | null = initialPath;
  const items: T[] = [];

  while (nextPath) {
    const payload = await spotifyRequest<any>(nextPath);
    const chunk = extractor(payload);
    items.push(...chunk.items);
    nextPath = chunk.next ? new URL(chunk.next).pathname + new URL(chunk.next).search : null;
  }

  return items;
}

export function mapSpotifyTrackItem(trackItem: any): SpotifyTrack | null {
  const track = trackItem?.item ?? trackItem?.track ?? trackItem;
  if (!track?.id || !track?.name || !Array.isArray(track?.artists)) {
    return null;
  }

  return {
    spotifyId: track.id,
    name: track.name,
    artists: track.artists.map((artist: any) => artist.name).filter(Boolean),
    album: track.album?.name,
    isrc: track.external_ids?.isrc,
    durationMs: track.duration_ms
  };
}

export async function authenticateSpotifyWithBrowser(): Promise<void> {
  const config = await readConfig();
  if (!config.spotify) {
    throw new Error("Spotify is not configured. Run `s2ym auth spotify` first.");
  }

  const { url, verifier } = buildSpotifyAuthorizationUrl(config.spotify);
  console.log("\nOpen this URL in your browser and approve the app:\n");
  console.log(url);
  console.log("");

  const code = await waitForOAuthCallback(config.spotify.redirectUri);
  const tokens = await exchangeCodeForTokens(config.spotify, code, verifier);
  await writeSpotifyTokens(tokens);
}

export async function listSpotifyPlaylists(): Promise<SpotifyPlaylist[]> {
  const playlists = await collectPaginated<SpotifyPlaylist>("/me/playlists?limit=50", (payload) => ({
    items: payload.items.map((item: any) => ({
      id: item.id,
      name: item.name,
      description: item.description ?? "",
      totalTracks: item.tracks?.total ?? 0,
      ownerName: item.owner?.display_name ?? item.owner?.id ?? undefined
    })),
    next: payload.next
  }));

  const enriched = await Promise.all(
    playlists.map(async (playlist) => {
      try {
        const details = await spotifyRequest<any>(
          await withUserMarket(
            `/playlists/${playlist.id}?fields=tracks(total),owner(display_name,id),name,description,id`
          )
        );
        const itemsSummary = await spotifyRequest<any>(
          await withUserMarket(`/playlists/${playlist.id}/items?limit=1&fields=total`)
        );
        return {
          ...playlist,
          name: details.name ?? playlist.name,
          description: details.description ?? playlist.description,
          totalTracks: itemsSummary.total ?? details.tracks?.total ?? playlist.totalTracks,
          ownerName: details.owner?.display_name ?? details.owner?.id ?? playlist.ownerName
        };
      } catch {
        return playlist;
      }
    })
  );

  return enriched;
}

export async function getSpotifyPlaylist(playlistId: string): Promise<SpotifyPlaylist> {
  const details = await spotifyRequest<any>(
    await withUserMarket(
      `/playlists/${playlistId}?fields=id,name,description,tracks(total),owner(display_name,id)`
    )
  );
  const itemsSummary = await spotifyRequest<any>(
    await withUserMarket(`/playlists/${playlistId}/items?limit=1&fields=total`)
  );
  return {
    id: details.id,
    name: details.name,
    description: details.description ?? "",
    totalTracks: itemsSummary.total ?? details.tracks?.total ?? 0,
    ownerName: details.owner?.display_name ?? details.owner?.id ?? undefined
  };
}

export async function getSpotifyPlaylistTracks(playlistId: string): Promise<SpotifyTrack[]> {
  try {
    const items: any[] = [];
    const limit = 100;
    let offset = 0;

    while (true) {
      const page = await spotifyRequest<any>(
        await withUserMarket(`/playlists/${playlistId}/items?limit=${limit}&offset=${offset}`)
      );
      const pageItems = Array.isArray(page.items) ? page.items : [];
      items.push(...pageItems);

      if (pageItems.length === 0 || items.length >= (page.total ?? 0)) {
        break;
      }

      offset += limit;
    }

    return items.map(mapSpotifyTrackItem).filter((item): item is SpotifyTrack => item !== null);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("Spotify API request failed (403)")) {
      throw new Error(
        `Spotify denied access to playlist '${playlistId}'. This usually means the playlist is not readable through the API for your account. Try a playlist created by you or another playlist that shows a non-zero track count.`
      );
    }
    throw error;
  }
}

export async function getLikedSongs(): Promise<SpotifyTrack[]> {
  const items = await collectPaginated(await withUserMarket("/me/tracks?limit=50"), (payload) => ({
    items: payload.items,
    next: payload.next
  }));
  return items.map(mapSpotifyTrackItem).filter((item): item is SpotifyTrack => item !== null);
}

export async function getFollowedArtists(): Promise<FollowedArtist[]> {
  const artists: FollowedArtist[] = [];
  let after: string | null = null;

  while (true) {
    const query = new URLSearchParams({ type: "artist", limit: "50" });
    if (after) {
      query.set("after", after);
    }
    const payload = await spotifyRequest<any>(`/me/following?${query.toString()}`);
    const chunk = payload.artists?.items ?? [];
    artists.push(
      ...chunk.map((artist: any) => ({
        spotifyId: artist.id,
        name: artist.name
      }))
    );
    after = payload.artists?.cursors?.after ?? null;
    if (!after || chunk.length === 0) {
      break;
    }
  }

  return artists;
}

export async function writeSpotifyCredentials(credentials: SpotifyCredentials): Promise<void> {
  const config = await readConfig();
  config.spotify = {
    ...credentials,
    redirectUri: credentials.redirectUri || defaults.spotifyRedirectUri
  };
  await writeConfig(config);
}

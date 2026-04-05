import os from "node:os";
import path from "node:path";

const appRoot = path.join(process.cwd(), ".s2ym");

export const paths = {
  appRoot,
  config: path.join(appRoot, "config.json"),
  spotifyTokens: path.join(appRoot, "spotify-tokens.json"),
  cache: path.join(appRoot, "song-cache.json"),
  stateDir: path.join(appRoot, "state"),
  reportsDir: path.join(appRoot, "reports")
};

export const defaults = {
  spotifyRedirectUri: "http://127.0.0.1:17862/callback",
  likedPlaylistName: "Spotify Liked Songs",
  batchSize: 10,
  stateFilePrefix: "transfer",
  userAgent: `spotify-to-ytmusic/${os.hostname()}`
};

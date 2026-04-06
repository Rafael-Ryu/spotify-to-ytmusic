#!/usr/bin/env node
import { Command } from "commander";
import prompts from "prompts";
import { defaults } from "./paths.js";
import { initStorage, listResumeEntries, readConfig, writeConfig } from "./storage.js";
import {
  authenticateSpotifyWithBrowser,
  getSpotifyPlaylist,
  listSpotifyPlaylists,
  parseSpotifyPlaylistId,
  writeSpotifyCredentials
} from "./spotify.js";
import {
  importAllPlaylists,
  importFollowedArtists,
  importLikedSongs,
  importPlaylist,
  listSpotifyPlaylistsForSelection,
  resumeTransfer
} from "./transfer-engine.js";
import { validateHeaders } from "./ytmusic.js";

async function ensureStorage(): Promise<void> {
  await initStorage();
}

function logReportPath(reportPath: string): void {
  console.log(`Report written to ${reportPath}`);
}

async function runInteractiveImport(): Promise<void> {
  const choices = await prompts({
    type: "select",
    name: "mode",
    message: "What do you want to import?",
    choices: [
      { title: "Single playlist", value: "playlist" },
      { title: "Import playlist by URL or ID", value: "external" },
      { title: "All playlists", value: "playlists" },
      { title: "Liked songs", value: "liked" },
      { title: "Followed artists", value: "artists" }
    ]
  });

  switch (choices.mode) {
    case "playlist": {
      const playlists = await listSpotifyPlaylistsForSelection();
      const selection = await prompts({
        type: "select",
        name: "playlistId",
        message: "Choose a Spotify playlist",
        choices: playlists.map((playlist) => ({
          title: `${playlist.name} (${playlist.totalTracks} tracks${playlist.ownerName ? `, ${playlist.ownerName}` : ""}, id ${playlist.id})`,
          value: playlist.id
        }))
      });
      const playlist = playlists.find((item) => item.id === selection.playlistId);
      if (!playlist) {
        throw new Error("Playlist selection was cancelled.");
      }
      logReportPath(await importPlaylist(playlist));
      break;
    }
    case "playlists":
      for (const reportPath of await importAllPlaylists()) {
        logReportPath(reportPath);
      }
      break;
    case "liked":
      logReportPath(await importLikedSongs());
      break;
    case "artists":
      logReportPath(await importFollowedArtists());
      break;
    case "external": {
      const input = await prompts({
        type: "text",
        name: "playlistUrl",
        message: "Paste a Spotify playlist URL or ID"
      });
      if (!input.playlistUrl) {
        throw new Error("Import cancelled.");
      }
      const playlistId = parseSpotifyPlaylistId(input.playlistUrl);
      const playlist = await getSpotifyPlaylist(playlistId);
      logReportPath(await importPlaylist(playlist));
      break;
    }
    default:
      throw new Error("Import cancelled.");
  }
}

async function configureSpotify(): Promise<void> {
  const current = await readConfig();
  const response = await prompts([
    {
      type: "text",
      name: "clientId",
      message: "Spotify client ID",
      initial: current.spotify?.clientId
    },
    {
      type: "text",
      name: "redirectUri",
      message: "Spotify redirect URI",
      initial: current.spotify?.redirectUri ?? defaults.spotifyRedirectUri
    }
  ]);

  await writeSpotifyCredentials({
    clientId: response.clientId,
    redirectUri: response.redirectUri
  });
  await authenticateSpotifyWithBrowser();
  console.log("Spotify authentication complete.");
}

async function configureYtMusic(headersPath?: string): Promise<void> {
  const config = await readConfig();
  const promptResult =
    headersPath ??
    (
      await prompts({
        type: "text",
        name: "headersPath",
        message: "Absolute path to the YouTube Music headers JSON file",
        initial: config.ytmusic?.headersPath
      })
    ).headersPath;

  await validateHeaders(promptResult);
  config.ytmusic = { headersPath: promptResult };
  await writeConfig(config);
  console.log("YouTube Music headers validated and saved.");
}

const program = new Command();
program.name("s2ym").description("Spotify to YouTube Music importer");

program.hook("preAction", async () => {
  await ensureStorage();
});

const authCommand = program.command("auth").description("Configure credentials");

authCommand
  .command("spotify")
  .description("Save Spotify credentials and complete OAuth")
  .action(async () => {
    await configureSpotify();
  });

authCommand
  .command("ytmusic")
  .description("Save and validate YouTube Music headers")
  .option("--headers <path>", "Path to exported headers JSON")
  .action(async (options: { headers?: string }) => {
    await configureYtMusic(options.headers);
  });

const importCommand = program.command("import").description("Import data from Spotify");

importCommand
  .command("playlist")
  .description("Import one Spotify playlist")
  .option("--id <playlistIdOrUrl>", "Spotify playlist ID or URL")
  .action(async (options: { id?: string }) => {
    if (options.id) {
      const playlistId = parseSpotifyPlaylistId(options.id);
      const playlists = await listSpotifyPlaylists();
      const playlist =
        playlists.find((item) => item.id === playlistId) ?? (await getSpotifyPlaylist(playlistId));
      logReportPath(await importPlaylist(playlist));
      return;
    }
    await runInteractiveImport();
  });

importCommand
  .command("playlists")
  .description("Import all Spotify playlists")
  .action(async () => {
    for (const reportPath of await importAllPlaylists()) {
      logReportPath(reportPath);
    }
  });

importCommand
  .command("liked")
  .description("Import Spotify liked songs")
  .action(async () => {
    logReportPath(await importLikedSongs());
  });

importCommand
  .command("artists")
  .description("Import followed Spotify artists")
  .action(async () => {
    logReportPath(await importFollowedArtists());
  });

program
  .command("playlists")
  .description("List Spotify playlists with IDs and track counts")
  .action(async () => {
    const playlists = await listSpotifyPlaylists();
    if (playlists.length === 0) {
      console.log("No Spotify playlists found.");
      return;
    }

    for (const playlist of playlists) {
      console.log(
        `${playlist.id}\t${playlist.totalTracks}\t${playlist.ownerName ?? "-"}\t${playlist.name}`
      );
    }
  });

program
  .command("resume")
  .description("Resume an interrupted transfer")
  .argument("[id]", "Transfer state ID")
  .action(async (id?: string) => {
    if (id) {
      logReportPath(await resumeTransfer(id));
      return;
    }

    const entries = await listResumeEntries();
    if (entries.length === 0) {
      console.log("No interrupted transfers found.");
      return;
    }
    const response = await prompts({
      type: "select",
      name: "resumeId",
      message: "Choose a transfer to resume",
      choices: entries.map((entry) => ({
        title: `${entry.label} (${entry.updatedAt})`,
        value: entry.id
      }))
    });
    logReportPath(await resumeTransfer(response.resumeId));
  });

program
  .command("status")
  .description("List interrupted transfers")
  .action(async () => {
    const entries = await listResumeEntries();
    if (entries.length === 0) {
      console.log("No interrupted transfers found.");
      return;
    }
    for (const entry of entries) {
      console.log(`${entry.id}\t${entry.kind}\t${entry.label}\t${entry.updatedAt}`);
    }
  });

program
  .command("interactive")
  .description("Run the guided import flow")
  .action(async () => {
    await runInteractiveImport();
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

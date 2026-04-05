# spotify-to-ytmusic

Command-line tool to migrate Spotify data into YouTube Music.

Current scope:

- Spotify playlists
- Spotify liked songs
- followed artists

This project is built around a Node.js CLI and a small Python bridge that calls `ytmusicapi` for YouTube Music operations.

## Status

This project is usable, but not finished in the “set and forget” sense. Spotify and YouTube Music both have API quirks, and the track matching step is heuristic. Expect some misses and review the generated report after each import.

## Requirements

- Node.js 22 or newer
- Python 3.10 or newer
- `ytmusicapi` installed in the active Python environment
- a Spotify app with `http://127.0.0.1:17862/callback` registered as a redirect URI
- a valid YouTube Music browser-auth JSON file for `ytmusicapi`

## Install

```bash
npm install
pip install ytmusicapi
npm run build
```

## Setup

### 1. Authenticate Spotify

```bash
npm run dev -- auth spotify
```

The CLI uses Authorization Code with PKCE. You only need the Spotify `client ID` and the redirect URI.

### 2. Authenticate YouTube Music

Generate a browser auth JSON that works with `ytmusicapi`, then run:

```bash
npm run dev -- auth ytmusic --headers /absolute/path/to/headers_auth.json
```

## Usage

Interactive flow:

```bash
npm run dev -- interactive
```

Direct commands:

```bash
npm run dev -- playlists
npm run dev -- import playlist --id <spotify_playlist_id>
npm run dev -- import playlists
npm run dev -- import liked
npm run dev -- import artists
npm run dev -- resume
npm run dev -- status
```

## How it works

- Spotify playlists are read through `/playlists/{id}/items`.
- The CLI normalizes title and artist text, optionally tries ISRC first, then searches YouTube Music.
- Matches are cached locally to avoid repeating the same search work.
- Imports are checkpointed so you can stop and resume later.

## Local state

Runtime files are stored in `.s2ym/`:

- `config.json`: local settings
- `spotify-tokens.json`: Spotify OAuth tokens
- `song-cache.json`: cached Spotify-to-YT Music matches
- `state/`: resumable import state
- `reports/`: JSON reports from completed imports

Do not commit anything from `.s2ym/`.

## Reports

Each import writes a report with:

- source name
- total and processed item count
- added and skipped tracks
- tracks or artists that could not be matched

## Known limitations

- YouTube Music access depends on browser auth headers and `ytmusicapi`, not an official public API.
- Track matching is heuristic. Some songs will not match cleanly.
- Playlist imports are the most exercised path right now. Liked songs and followed artists work, but have had less real-world testing.
- The CLI is intentionally conservative about duplicates, which can skip alternate versions of the same song.

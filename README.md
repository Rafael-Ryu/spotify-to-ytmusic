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

This project expects the same browser-auth JSON that `ytmusicapi` uses.

The easiest way to generate it is to copy a real authenticated request from `music.youtube.com` and let `ytmusicapi` turn that into `headers_auth.json`.

1. Open `https://music.youtube.com` in a browser where you are already logged in.
2. Open Developer Tools and go to the `Network` tab.
3. Trigger a request inside the app.
   Good examples:
   - open `Library`
   - open a playlist
   - scroll until new content loads
4. Look for a successful authenticated request to `music.youtube.com`.
   A `browse` request is usually the easiest one to use.
5. Copy the raw request headers from that request.
   - Firefox: right click the request, then `Copy` -> `Copy request headers`
   - Chrome or Edge: open the request and copy the `Request Headers` block; `Copy as fetch` can also work if you extract just the headers
6. Run:

```bash
ytmusicapi browser
```

7. Paste the copied raw headers when `ytmusicapi` asks for them.
8. Save the generated file as `headers_auth.json`.

If you prefer to do the same step from Python, `ytmusicapi` exposes it directly:

```python
import ytmusicapi

ytmusicapi.setup(
    filepath="headers_auth.json",
    headers_raw="<paste the raw request headers here>"
)
```

After that, register the file with this CLI:

```bash
npm run dev -- auth ytmusic --headers /absolute/path/to/headers_auth.json
```

Important notes:

- `headers_auth.json` is sensitive. Do not commit it.
- The session behind that file expires eventually. If YouTube Music auth starts failing, generate a fresh file and run `auth ytmusic` again.
- This setup is based on the `ytmusicapi` browser-auth flow, not an official public YouTube Music API.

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

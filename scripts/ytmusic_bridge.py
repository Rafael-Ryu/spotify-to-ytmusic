#!/usr/bin/env python3
import json
import sys

try:
    from ytmusicapi import YTMusic
except ImportError as exc:
    print(json.dumps({"ok": False, "error": "Missing python package 'ytmusicapi'. Install it with: pip install ytmusicapi"}))
    sys.exit(0)


def respond_ok(data):
    print(json.dumps({"ok": True, "data": data}))


def respond_error(message):
    print(json.dumps({"ok": False, "error": message}))


def client(headers_path):
    return YTMusic(auth=headers_path)


def simplify_track_results(items):
    results = []
    for item in items or []:
        video_id = item.get("videoId")
        title = item.get("title")
        artists = [artist.get("name") for artist in item.get("artists", []) if artist.get("name")]
        if video_id and title:
            results.append(
                {
                    "videoId": video_id,
                    "title": title,
                    "artists": artists,
                    "durationSeconds": item.get("duration_seconds"),
                    "album": (item.get("album") or {}).get("name"),
                }
            )
    return results


def simplify_artist_results(items):
    results = []
    for item in items or []:
        browse_id = item.get("browseId")
        name = item.get("artist") or item.get("title")
        if browse_id and name:
            results.append({"browseId": browse_id, "name": name})
    return results


def validate_headers(headers_path):
    ytm = client(headers_path)
    ytm.get_library_playlists(limit=1)
    return {"ok": True}


def search_track_action(headers_path, query):
    ytm = client(headers_path)
    return simplify_track_results(ytm.search(query, filter="songs", limit=10))


def search_track_by_isrc_action(headers_path, isrc):
    ytm = client(headers_path)
    return simplify_track_results(ytm.search(f'"{isrc}"', filter="songs", limit=10))


def list_playlists(headers_path):
    ytm = client(headers_path)
    playlists = ytm.get_library_playlists(limit=500)
    return [{"id": item["playlistId"], "title": item["title"]} for item in playlists if item.get("playlistId")]


def create_playlist(headers_path, title, description):
    ytm = client(headers_path)
    return ytm.create_playlist(title, description)


def get_playlist_video_ids(headers_path, playlist_id):
    ytm = client(headers_path)
    playlist = ytm.get_playlist(playlist_id, limit=None)
    return [track["videoId"] for track in playlist.get("tracks", []) if track.get("videoId")]


def add_playlist_items(headers_path, playlist_id, video_ids):
    ytm = client(headers_path)
    return ytm.add_playlist_items(playlist_id, video_ids, duplicates=False)


def search_artist_action(headers_path, name):
    ytm = client(headers_path)
    return simplify_artist_results(ytm.search(name, filter="artists", limit=10))


def follow_artist_action(headers_path, channel_id):
    ytm = client(headers_path)
    ytm.subscribe_artists([channel_id])
    return {"ok": True}


def main():
    try:
        request = json.load(sys.stdin)
        action = request.get("action")
        payload = request.get("payload") or {}

        if action == "validate_headers":
            respond_ok(validate_headers(payload["headersPath"]))
        elif action == "search_track":
            respond_ok(search_track_action(payload["headersPath"], payload["query"]))
        elif action == "search_track_by_isrc":
            respond_ok(search_track_by_isrc_action(payload["headersPath"], payload["isrc"]))
        elif action == "list_playlists":
            respond_ok(list_playlists(payload["headersPath"]))
        elif action == "create_playlist":
            respond_ok(create_playlist(payload["headersPath"], payload["title"], payload["description"]))
        elif action == "get_playlist_video_ids":
            respond_ok(get_playlist_video_ids(payload["headersPath"], payload["playlistId"]))
        elif action == "add_playlist_items":
            respond_ok(add_playlist_items(payload["headersPath"], payload["playlistId"], payload["videoIds"]))
        elif action == "search_artist":
            respond_ok(search_artist_action(payload["headersPath"], payload["name"]))
        elif action == "follow_artist":
            respond_ok(follow_artist_action(payload["headersPath"], payload["channelId"]))
        else:
            respond_error(f"Unsupported action: {action}")
    except Exception as exc:
        respond_error(str(exc))


if __name__ == "__main__":
    main()

import { describe, expect, it } from "vitest";
import { mapSpotifyTrackItem, parseSpotifyPlaylistId } from "../src/spotify.js";

describe("spotify item mapping", () => {
  it("maps playlist /items payload entries", () => {
    const result = mapSpotifyTrackItem({
      item: {
        id: "track-1",
        name: "ALiCE&u",
        artists: [{ name: "Ayunda Risu" }],
        album: { name: "ALiCE&u" },
        external_ids: { isrc: "JPV752205441" },
        duration_ms: 279529
      }
    });

    expect(result).toEqual({
      spotifyId: "track-1",
      name: "ALiCE&u",
      artists: ["Ayunda Risu"],
      album: "ALiCE&u",
      isrc: "JPV752205441",
      durationMs: 279529
    });
  });
});

describe("parseSpotifyPlaylistId", () => {
  it("returns raw ID unchanged", () => {
    expect(parseSpotifyPlaylistId("37i9dQZF1DXcBWIGoYBM5M")).toBe("37i9dQZF1DXcBWIGoYBM5M");
  });

  it("parses a plain URL", () => {
    expect(
      parseSpotifyPlaylistId("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")
    ).toBe("37i9dQZF1DXcBWIGoYBM5M");
  });

  it("parses a URL with si query param", () => {
    expect(
      parseSpotifyPlaylistId(
        "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123"
      )
    ).toBe("37i9dQZF1DXcBWIGoYBM5M");
  });

  it("parses a Spotify URI", () => {
    expect(parseSpotifyPlaylistId("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M")).toBe(
      "37i9dQZF1DXcBWIGoYBM5M"
    );
  });

  it("handles URL with trailing slash", () => {
    expect(
      parseSpotifyPlaylistId("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M/")
    ).toBe("37i9dQZF1DXcBWIGoYBM5M");
  });
});

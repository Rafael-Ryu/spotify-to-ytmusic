import { describe, expect, it } from "vitest";
import { mapSpotifyTrackItem } from "../src/spotify.js";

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

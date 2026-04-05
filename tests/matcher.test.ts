import { describe, expect, it } from "vitest";
import { cacheKeyForTrack, chooseBestMatch, normalizeText } from "../src/matcher.js";
import type { SpotifyTrack } from "../src/types.js";

describe("matcher", () => {
  it("normalizes common noise from song titles", () => {
    expect(normalizeText("My Song - 2011 Remastered (feat. Somebody)")).toBe("my song");
  });

  it("builds stable cache keys", () => {
    const track: SpotifyTrack = {
      spotifyId: "123",
      name: "Track Name",
      artists: ["Artist"],
      isrc: "BR123"
    };
    expect(cacheKeyForTrack(track)).toBe(cacheKeyForTrack(track));
  });

  it("chooses a strong exact match", () => {
    const track: SpotifyTrack = {
      spotifyId: "123",
      name: "Blinding Lights",
      artists: ["The Weeknd"],
      durationMs: 200000
    };

    const result = chooseBestMatch(track, [
      {
        videoId: "a",
        title: "Blinding Lights",
        artists: ["The Weeknd"],
        durationSeconds: 200
      },
      {
        videoId: "b",
        title: "Different Song",
        artists: ["Other Artist"],
        durationSeconds: 240
      }
    ]);

    expect(result.candidate?.videoId).toBe("a");
    expect(result.score).toBeGreaterThanOrEqual(85);
  });
});

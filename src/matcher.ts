import crypto from "node:crypto";
import type { MatchResult, SpotifyTrack, TrackSearchCandidate } from "./types.js";

const noiseTokens = [
  /\(feat\.[^)]+\)/gi,
  /\[feat\.[^\]]+\]/gi,
  /\(with [^)]+\)/gi,
  /-\s*\d{4}\s*remaster(?:ed)?\b.*$/gi,
  /-\s*remaster(?:ed)?\b.*$/gi,
  /-\s*live\b.*$/gi,
  /\bremaster(?:ed)?\b/gi,
  /\blive\b/gi,
  /\bradio edit\b/gi,
  /\bmono\b/gi,
  /\bstereo\b/gi
];

export function normalizeText(value: string): string {
  let result = value.normalize("NFKD").toLowerCase();
  for (const token of noiseTokens) {
    result = result.replace(token, " ");
  }
  result = result.replace(/[^a-z0-9]+/g, " ");
  return result.trim().replace(/\s+/g, " ");
}

export function cacheKeyForTrack(track: SpotifyTrack): string {
  const base = JSON.stringify({
    id: track.spotifyId,
    name: normalizeText(track.name),
    artists: track.artists.map(normalizeText),
    isrc: track.isrc ?? null
  });
  return crypto.createHash("sha1").update(base).digest("hex");
}

function scoreCandidate(track: SpotifyTrack, candidate: TrackSearchCandidate): MatchResult {
  const normalizedTrack = normalizeText(track.name);
  const normalizedCandidate = normalizeText(candidate.title);
  const trackArtists = track.artists.map(normalizeText);
  const candidateArtists = candidate.artists.map(normalizeText);

  let score = 0;

  if (normalizedTrack === normalizedCandidate) {
    score += 65;
  } else if (
    normalizedTrack.includes(normalizedCandidate) ||
    normalizedCandidate.includes(normalizedTrack)
  ) {
    score += 45;
  }

  const artistMatches = trackArtists.filter((artist) => candidateArtists.includes(artist)).length;
  if (artistMatches > 0) {
    score += Math.min(30, artistMatches * 15);
  }

  if (track.durationMs && candidate.durationSeconds) {
    const delta = Math.abs(track.durationMs / 1000 - candidate.durationSeconds);
    if (delta <= 2) {
      score += 10;
    } else if (delta <= 5) {
      score += 5;
    }
  }

  const reason =
    score >= 85 ? "strong-match" : score >= 70 ? "good-match" : score >= 55 ? "weak-match" : "no-match";
  return { candidate, score, reason };
}

export function chooseBestMatch(
  track: SpotifyTrack,
  candidates: TrackSearchCandidate[],
  minimumScore = 70
): MatchResult {
  if (candidates.length === 0) {
    return { candidate: null, score: 0, reason: "no-candidates" };
  }

  const scored = candidates.map((candidate) => scoreCandidate(track, candidate));
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  if (!best || best.score < minimumScore) {
    return {
      candidate: null,
      score: best?.score ?? 0,
      reason: best?.reason ?? "below-threshold"
    };
  }

  return best;
}

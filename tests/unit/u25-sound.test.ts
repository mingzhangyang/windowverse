import { describe, expect, it } from "vitest";
import { arrange, THEME_TONES } from "../../src/app/score";
import { pickMimeType } from "../../src/app/recorder";
import { directLetter, type ShowPerformance } from "../../src/letter/director";
import { createLetter, MOODS } from "../../src/letter/document";

const score = (show: ShowPerformance) => arrange(show.config, show.schedule, [], show.body.startMs, show);

describe("U25 arrangement", () => {
  it("aligns light attacks and city cues with the directed timeline", () => {
    const letter = createLetter(["第一段文字会分页", "夜"], 7, "love");
    letter.paragraphs[1]!.emphasis = true;
    const show = directLetter(letter);
    const voices = score(show);
    expect(voices).toEqual(score(show));
    const lights = voices.filter(v => v.track === "lights");
    expect(lights.map(v => v.atMs)).toEqual(show.shots.map(s => s.startMs));
    expect(lights.at(-1)!.level).toBeGreaterThan(lights[0]!.level);
    expect(voices.filter(v => v.track === "city").map(v => v.atMs))
      .toEqual([...show.tracks.audio.map(v => v.atMs), show.shots.at(-1)!.exitAtMs].sort((a,b) => a-b));
  });

  it("varies rhythm by mood and keeps seeded pitches in the theme scale", () => {
    const rhythms = new Set<number>();
    for (const mood of MOODS) {
      const show = directLetter(createLetter(["月", "夜"], 11, mood));
      const voices = score(show);
      rhythms.add(voices.find(v => v.track === "music")!.atMs - show.body.startMs);
      const alternate = arrange({ ...show.config, seed: 12 }, show.schedule, [], show.body.startMs, show);
      expect(alternate.filter(v => v.track === "lights")).not.toEqual(voices.filter(v => v.track === "lights"));
      for (const v of voices) {
        const semitones = Math.round(12 * Math.log2(v.hz / THEME_TONES[show.config.theme].root));
        expect([0, 2, 4, 7, 9]).toContain((semitones + 24) % 12);
      }
    }
    expect(rhythms.size).toBe(6);
  });

  it("requires an explicit audio codec and preserves the video-only choice", () => {
    expect(pickMimeType(m => m.includes("vp8"), true)).toBe("video/webm;codecs=vp8,opus");
    expect(pickMimeType(m => m.includes("mp4"), true)).toContain("mp4a");
    expect(pickMimeType(m => m === "video/webm", true)).toBeUndefined();
    expect(pickMimeType(() => true)).toBe("video/webm;codecs=vp9");
  });
});

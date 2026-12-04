// Recipient play view (M5, spec §11): boots from a share link with the
// play flag and shows ONLY the light show — no editor panel. Minimal
// chrome (tap to play/pause, replay, fullscreen, progress hairline), a
// big play button when playback starts paused (reduced motion), a CTA
// that reopens the same config in the editor, and a friendly full-screen
// error for corrupt links (never a blank page).

import { Player } from "./player";
import { aspectValue, initialQualityLevel, readQualityEnv, stageBox } from "./editorState";
import { decodeShowConfig } from "../sharing/codec/codec";
import type { ShowConfig } from "../engine/config/showConfig";
import { t } from "./i18n";

const $ = (id: string) => document.getElementById(id)!;

export interface PlayViewHandle {
  destroy(): void;
}

/**
 * Boot the play view on the shared stage canvas. `encoded` is the raw
 * (still URI-escaped) codec payload from the route; null/invalid payloads
 * land on the error surface.
 */
export async function bootPlayView(encoded: string | null): Promise<PlayViewHandle> {
  document.body.classList.add("play-mode");
  document.title = t("brand");
  const canvas = $("stage") as unknown as HTMLCanvasElement;
  const stageWrap = $("stageWrap");
  const chrome = $("playChrome");
  const bigPlay = $("bigPlay") as HTMLButtonElement;
  const errorBox = $("playError");
  chrome.hidden = false;

  let cfg: ShowConfig;
  try {
    if (!encoded) throw new Error(t("playNoConfig"));
    cfg = await decodeShowConfig(decodeURIComponent(encoded));
  } catch (e) {
    chrome.hidden = true;
    bigPlay.hidden = true;
    // Decoder/JSON errors are developer detail (and can echo garbled bytes);
    // recipients get a plain explanation, the console keeps the cause.
    console.warn("SkyLetter: share link could not be opened:", e);
    $("playErrorMsg").textContent = encoded
      ? t("playCorrupt")
      : t("playEmpty");
    errorBox.hidden = false;
    $("playErrorBtn").addEventListener("click", () => {
      location.href = location.pathname;
    });
    return { destroy: () => {} };
  }

  document.title = t("showTitle", { title: cfg.title });
  ($("playCta") as HTMLAnchorElement).href = `#c=${encoded}`;
  $("playTitle").textContent = cfg.title;
  canvas.setAttribute("aria-label", t("stageLabel", { text: cfg.scenes.map((s) => s.text).join("") }));

  const player = new Player(canvas, {
    onStatus: (s) => {
      const fill = $("playProgressFill");
      fill.style.width = s.durationMs > 0 ? `${Math.min(100, (s.timeMs / s.durationMs) * 100)}%` : "0%";
      $("playToggle").textContent = player.isPlayingIntent ? "⏸" : "▶";
      bigPlay.hidden = player.isPlayingIntent;
    },
  });
  player.aspectRatio = aspectValue(cfg.aspectRatio);
  // §13 initial-quality heuristic (M6): recipients get the "auto"
  // treatment — constrained devices start one quality tier lower.
  const hint = initialQualityLevel("auto", readQualityEnv());
  if (hint !== null) {
    player.engine.quality.startLevel = hint;
    player.engine.quality.level = hint;
  }

  const applyLayout = (): void => {
    const box = stageBox(stageWrap.clientWidth, stageWrap.clientHeight, cfg.aspectRatio);
    canvas.style.width = `${box.width}px`;
    canvas.style.height = `${box.height}px`;
    player.fit();
  };
  const ro = new ResizeObserver(applyLayout);
  ro.observe(stageWrap);
  applyLayout();

  const reduced =
    window.matchMedia("(prefers-reduced-motion: reduce)").matches || (cfg.playback.lowMotion ?? false);
  player.engine.lowMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const toggle = (): void => {
    if (player.isPlayingIntent) player.pause();
    else player.play();
    bigPlay.hidden = player.isPlayingIntent;
    $("playToggle").textContent = player.isPlayingIntent ? "⏸" : "▶";
  };
  canvas.addEventListener("click", toggle);
  bigPlay.addEventListener("click", toggle);
  $("playToggle").addEventListener("click", toggle);
  $("playReplay").addEventListener("click", () => {
    player.replay();
    bigPlay.hidden = true;
  });
  $("playFs").addEventListener("click", () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void stageWrap.requestFullscreen?.().catch(() => {});
  });
  document.addEventListener("fullscreenchange", applyLayout);
  ($("playCta") as HTMLAnchorElement).addEventListener("click", (ev) => {
    ev.preventDefault();
    location.hash = `#c=${encoded}`;
    location.reload();
  });

  $("loadingOverlay").classList.remove("hidden");
  try {
    await player.load(cfg);
  } finally {
    $("loadingOverlay").classList.add("hidden");
  }
  if (reduced) {
    // Respect reduced motion: start paused behind the big play button.
    bigPlay.hidden = false;
    player.engine.renderAt(0);
  } else {
    player.play();
    bigPlay.hidden = true;
  }

  return {
    destroy: () => {
      ro.disconnect();
      document.removeEventListener("fullscreenchange", applyLayout);
      player.destroy();
    },
  };
}

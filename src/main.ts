import { Player } from "./app/player";
import {
  createDefaultShowConfig,
  validateShowConfig,
  type PlaybackMode,
  type ShowConfig,
} from "./engine/config/showConfig";
import { segmentGraphemes } from "./engine/glyph/glyph";
import { THEMES, getTheme } from "./engine/themes/themes";
import type { ThemeId } from "./engine/config/showConfig";
import { ANIMATION_PRESETS, getPreset } from "./engine/animation/presets";
import { ENTER_IDS, EXIT_IDS, HOLD_IDS } from "./engine/animation/effects";
import { encodeShowConfig, decodeShowConfig } from "./sharing/codec/codec";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => $(id) as HTMLInputElement;
const select = (id: string) => $(id) as HTMLSelectElement;
let cfg: ShowConfig = createDefaultShowConfig();
let scrubbing = false;

const player = new Player(canvas, {
  onStatus: (s) => {
    $("quality").textContent = `quality: ${["high", "medium", "low"][s.quality]}`;
    $("font").textContent = `font: ${s.font}`;
    $("layoutNow").textContent = `layout: ${s.layout}`;
    $("note").textContent = s.note;
    $("unit").textContent = s.unit ? `now showing: ${s.unit} (${s.phase})` : "";
    $("clock").textContent = `${(s.timeMs / 1000).toFixed(1)}s / ${(s.durationMs / 1000).toFixed(1)}s`;
    if (!scrubbing && s.durationMs > 0) {
      input("seek").value = String(Math.round((s.timeMs / s.durationMs) * 1000));
    }
    player.engine.lowMotion =
      input("lowMotion").checked ||
      (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  },
});

function fillOptions(sel: HTMLSelectElement, values: readonly string[], labels?: Map<string, string>): void {
  sel.innerHTML = "";
  for (const v of values) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = labels?.get(v) ?? v;
    sel.appendChild(o);
  }
}

function readControls(): ShowConfig {
  const text = input("text").value;
  const candidate = Number(input("seed").value);
  const seed = Number.isFinite(candidate) ? candidate : cfg.seed;
  const mode = select("pbMode").value as PlaybackMode;
  const textChanged = text !== cfg.scenes.map(s => s.text).join("");
  const regroup = mode !== cfg.playback.mode && cfg.scenes.every(
    s => Object.keys(s).length === 1 && segmentGraphemes(s.text).length === 1,
  );
  const scenes = textChanged || regroup ? [{ text }] : cfg.scenes;
  const candidateCfg: ShowConfig = {
    ...cfg,
    title: textChanged ? text.slice(0, 80) : cfg.title,
    scenes,
    seed,
    theme: select("theme").value as ThemeId,
    weather: { kind: select("weatherKind").value, intensity: Number(input("weatherIntensity").value) || 0 },
    camera: { mode: select("camera").value },
    city: { ...cfg.city, layout: select("layout").value || cfg.city.layout },
    playback: {
      ...cfg.playback,
      mode,
      preset: select("preset").value,
      enter: select("enterFx").value,
      hold: select("holdFx").value,
      exit: select("exitFx").value,
      speed: Number(select("speed").value) || 1,
      loop: input("loop").checked,
      lowMotion: input("lowMotion").checked,
      segmentSeparator: input("separator").value,
      scrollDirection: select("scrollDir").value,
    },
  };
  const result = validateShowConfig(candidateCfg);
  if (!result.ok) throw new Error(result.errors.join("; "));
  return result.config;
}

let reloadRevision = 0;
let loaded = false;
async function reload(intent?: "play" | "replay"): Promise<void> {
  let revision = reloadRevision;
  try {
    const next = readControls();
    $("status").textContent = "";
    if (!loaded || JSON.stringify(next) !== JSON.stringify(cfg)) {
      revision = ++reloadRevision;
      loaded = false;
      const pending = player.load(next);
      // Queue intent before awaiting: later Pause or reload wins.
      if (intent) player.play();
      await pending;
      if (revision === reloadRevision) {
        cfg = next;
        loaded = true;
      }
    } else if (intent === "replay") player.replay();
    else if (intent === "play") player.play();
  } catch (e) {
    if (revision === reloadRevision) $("status").textContent = "Cannot play: " + (e as Error).message;
  }
}

function syncControlsFromConfig(): void {
  input("text").value = cfg.scenes.map((s) => s.text).join("");
  input("seed").value = String(cfg.seed);
  select("theme").value = cfg.theme;
  select("weatherKind").value = cfg.weather.kind;
  input("weatherIntensity").value = String(cfg.weather.intensity);
  // Both accepted pull-out spellings have identical camera behavior. Keep the
  // UI's canonical spelling so a shared alias never leaves the select empty.
  select("camera").value = cfg.camera.mode === "pull-out" ? "slow-zoom-out" : cfg.camera.mode;
  select("layout").value = cfg.city.layout;
  select("pbMode").value = cfg.playback.mode;
  select("preset").value = cfg.playback.preset ?? "romantic-letter";
  const preset = getPreset(cfg.playback.preset);
  select("enterFx").value = cfg.playback.enter ?? preset.enter;
  select("holdFx").value = cfg.playback.hold ?? preset.hold;
  select("exitFx").value = cfg.playback.exit ?? preset.exit;
  select("speed").value = String(cfg.playback.speed ?? 1);
  input("loop").checked = cfg.playback.loop;
  input("lowMotion").checked = cfg.playback.lowMotion ?? false;
  input("separator").value = cfg.playback.segmentSeparator ?? "";
  select("scrollDir").value = cfg.playback.scrollDirection ?? "rtl";
}

async function init(): Promise<void> {
  fillOptions(select("theme"), THEMES.map((t) => t.id),
    new Map(THEMES.map((t) => [t.id, `${t.nameZh} ${t.nameEn}`])));
  fillOptions(select("preset"), ANIMATION_PRESETS.map((p) => p.id),
    new Map(ANIMATION_PRESETS.map((p) => [p.id, `${p.nameZh} ${p.nameEn}`])));
  fillOptions(select("enterFx"), ENTER_IDS);
  fillOptions(select("holdFx"), HOLD_IDS);
  fillOptions(select("exitFx"), EXIT_IDS);

  const hash = location.hash;
  if (hash.includes("s=")) {
    try {
      cfg = await decodeShowConfig(decodeURIComponent(hash.split("s=")[1]!));
      $("mode").textContent = "Player mode · " + cfg.title;
    } catch (e) {
      $("mode").textContent = "Invalid share link: " + (e as Error).message;
    }
  }
  syncControlsFromConfig();
  try {
    await player.load(cfg);
    loaded = true;
    player.play();
  } catch (e) {
    $("status").textContent = "Cannot play: " + (e as Error).message;
  }

  $("play").onclick = () => void reload("play");
  $("pause").onclick = () => player.pause();
  $("replay").onclick = () => void reload("replay");
  for (const id of ["pbMode", "enterFx", "holdFx", "exitFx", "layout", "scrollDir", "weatherKind", "camera"]) {
    select(id).onchange = () => void reload();
  }
  input("weatherIntensity").onchange = () => void reload();
  select("theme").onchange = () => {
    // A theme carries a default animation preset (§9): adopt it (and its
    // effect triple) when the theme changes, like the preset selector does.
    const theme = getTheme(select("theme").value);
    select("preset").value = theme.preset;
    const preset = getPreset(theme.preset);
    select("enterFx").value = preset.enter;
    select("holdFx").value = preset.hold;
    select("exitFx").value = preset.exit;
    void reload();
  };
  select("preset").onchange = () => {
    const preset = getPreset(select("preset").value);
    select("enterFx").value = preset.enter;
    select("holdFx").value = preset.hold;
    select("exitFx").value = preset.exit;
    void reload();
  };
  select("speed").onchange = () => {
    const speed = Number(select("speed").value) || 1;
    // A pending load owns a snapshot of the controls. Supersede it so the
    // latest speed is not overwritten by an older load on completion.
    if (!loaded) { void reload(); return; }
    cfg.playback.speed = speed;
    player.setSpeed(speed);
  };
  input("loop").onchange = () => void reload();
  input("lowMotion").onchange = () => void reload();
  input("separator").onchange = () => void reload();
  input("seed").onchange = () => void reload();
  input("regen").onclick = () => {
    if (input("lockSeed").checked) return;
    input("seed").value = String(Math.floor(Math.random() * 1_000_000));
    void reload();
  };
  const seek = input("seek");
  seek.addEventListener("pointerdown", () => { scrubbing = true; });
  seek.addEventListener("pointerup", () => { scrubbing = false; });
  seek.addEventListener("pointercancel", () => { scrubbing = false; });
  seek.addEventListener("input", () => {
    const dur = player.engine.durationMs;
    if (dur > 0) player.seek((Number(seek.value) / 1000) * dur);
  });
  $("share").onclick = async () => {
    const status = $("status");
    try {
      const c = readControls();
      const enc = await encodeShowConfig(c);
      const url = `${location.origin}${location.pathname}#s=${encodeURIComponent(enc)}`;
      await navigator.clipboard?.writeText(url).catch(() => {});
      status.textContent = url;
    } catch (e) {
      status.textContent = "Cannot share: " + (e as Error).message;
    }
  };
}
void init();

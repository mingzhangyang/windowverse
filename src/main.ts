import { Player } from "./app/player";
import {
  createDefaultShowConfig,
  createTextShowConfig,
  type ShowConfig,
} from "./engine/config/showConfig";
import { encodeShowConfig, decodeShowConfig } from "./sharing/codec/codec";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const $ = (id: string) => document.getElementById(id)!;
let cfg: ShowConfig = createDefaultShowConfig();

const player = new Player(canvas, {
  onStatus: (s) => {
    $("quality").textContent = `quality: ${["high", "medium", "low"][s.quality]}`;
    $("font").textContent = `font: ${s.font}`;
    $("layoutNow").textContent = `layout: ${s.layout}`;
    $("note").textContent = s.note;
    $("unit").textContent = s.unit ? `now showing: ${s.unit}` : "";
  },
});

function readControls(): ShowConfig {
  const text = ($("text") as HTMLInputElement).value;
  const layout = ($("layout") as HTMLSelectElement).value || cfg.city.layout;
  const candidate = Number(($("seed") as HTMLInputElement).value);
  const seed = Number.isFinite(candidate) ? candidate : cfg.seed;
  const base: ShowConfig = { ...cfg, seed, city: { ...cfg.city, layout } };
  // Replay/city-only changes must keep canonical scene boundaries and metadata.
  if (text === cfg.scenes.map(s => s.text).join("")) return base;
  try { return createTextShowConfig(base, text); }
  catch { return base; }
}

async function reload(): Promise<void> {
  cfg = readControls();
  await player.load(cfg);
}

async function init(): Promise<void> {
  const hash = location.hash;
  if (hash.includes("s=")) {
    try {
      cfg = await decodeShowConfig(decodeURIComponent(hash.split("s=")[1]!));
      $("mode").textContent = "Player mode · " + cfg.title;
    } catch (e) {
      $("mode").textContent = "Invalid share link: " + (e as Error).message;
    }
  }
  ($("text") as HTMLInputElement).value = cfg.scenes.map((s) => s.text).join("");
  ($("seed") as HTMLInputElement).value = String(cfg.seed);
  ($("layout") as HTMLSelectElement).value = cfg.city.layout;
  await player.load(cfg);
  player.play();

  $("play").onclick = () => player.play();
  $("pause").onclick = () => player.pause();
  $("replay").onclick = () => {
    void reload();
    player.play(); // queue intent now; a later Pause or reload takes precedence
  };
  $("layout").onchange = () => void reload();
  $("seed").onchange = () => void reload();
  $("regen").onclick = () => {
    if (($("lockSeed") as HTMLInputElement).checked) return;
    ($("seed") as HTMLInputElement).value = String(Math.floor(Math.random() * 1_000_000));
    void reload();
  };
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

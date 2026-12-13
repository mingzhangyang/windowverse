// Run against npm run dev. Requires Chromium, ffprobe and ffmpeg on PATH.
// Isolate lights, mark the first body frame in the actual captured canvas,
// and compare it with the first audible sample after the limiter.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 }, locale: "zh-CN" });
  await page.goto("http://localhost:5173/?classic&renderer=2d");
  const url = await page.evaluate(async () => {
    const { createDefaultShowConfig } = await import("/src/engine/config/showConfig.ts");
    const { encodeShowConfig } = await import("/src/sharing/codec/codec.ts");
    const config = createDefaultShowConfig();
    config.scenes = [{ text: "星" }];
    Object.assign(config.playback, {mode:"whole", loop:false, enterMs:500, holdMs:700, exitMs:500});
    return location.href + "#c=" + encodeURIComponent(await encodeShowConfig(config));
  });
  await page.goto("about:blank");
  await page.goto(url);
  await page.locator("#btnShare").click();
  await page.locator("#mixControls summary").click();
  for (const name of ["ambient", "music", "city"]) await page.locator("#mix-" + name).press("Home");
  await page.locator("#shareClose").click();
  await page.evaluate(async () => {
    const { CityLightEngineImpl } = await import("/src/engine/engine.ts");
    const draw = CityLightEngineImpl.prototype.renderAt;
    CityLightEngineImpl.prototype.renderAt = function (ms) {
      draw.call(this, ms);
      const lit = ms >= this.openingMs;
      const canvas = document.getElementById("stage");
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = lit ? "#fff" : "#000";
      ctx.fillRect(0, 0, 32, 32);
      if (lit && window.armed) window.frame ??= window.bus.context.currentTime;
    };
    const compressor = AudioContext.prototype.createDynamicsCompressor;
    AudioContext.prototype.createDynamicsCompressor = function () {
      return window.bus = compressor.call(this);
    };
  });
  await page.locator("#btnSound").click();
  await page.evaluate(async () => {
    const ctx = window.bus.context;
    const url = URL.createObjectURL(new Blob([`
      registerProcessor("attack", class extends AudioWorkletProcessor {
        process(inputs) {
          const i = inputs[0][0]?.findIndex(x => Math.abs(x) > 0.003);
          if (i >= 0) this.port.postMessage(currentTime + i / sampleRate);
          return true;
        }
      })`], {type:"text/javascript"}));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const meter = new AudioWorkletNode(ctx, "attack");
    window.bus.connect(meter).connect(ctx.destination);
    meter.port.onmessage = e => { if (window.armed && e.data > window.armed) window.note ??= e.data; };
    document.getElementById("btnReplay").click();
    window.armed = ctx.currentTime + 1;
    window.frame = undefined;
  });
  await page.waitForFunction(() => window.frame && window.note);
  const live = await page.evaluate(() => (window.note - window.frame) * 1000);
  console.log("Live audio minus frame (ms)", live);
  await page.locator("#btnSound").click(); // capture with speakers off
  await page.locator("#btnShare").click();
  await page.locator("#recordAudio").check();
  const waiting = page.waitForEvent("download", {timeout: 60000});
  await page.locator("#shareRecord").click();
  const path = await (await waiting).path();
  const decode = (...args) => execFileSync("ffmpeg", ["-v","error","-i",path,...args,"pipe:1"], {maxBuffer: 20_000_000});
  const timestamps = execFileSync("ffprobe", ["-v","error","-select_streams","v","-show_entries","frame=pts_time",
    "-of","csv=p=0",path], {encoding:"utf8"}).trim().split("\n").map(Number);
  const frames = decode("-vf","crop=16:16:4:4,scale=1:1","-pix_fmt","gray","-vsync","0","-f","rawvideo");
  const video = timestamps[frames.findIndex(x => x > 200)];
  const pcm = decode("-ac","1","-f","f32le");
  const first = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4).findIndex(x => Math.abs(x) > 0.003);
  // MediaRecorder timestamps can have gaps. Use the PTS of the decoded
  // audio frame containing the attack instead of extrapolating from PTS 0.
  const probe = JSON.parse(execFileSync("ffprobe", ["-v","error","-select_streams","a",
    "-show_entries","stream=sample_rate:frame=pts_time,nb_samples","-of","json",path]));
  let offset = first;
  const frame = probe.frames.find(f => {
    if (offset < f.nb_samples) return true;
    offset -= f.nb_samples;
    return false;
  });
  const audio = Number(frame.pts_time) + offset / Number(probe.streams[0].sample_rate);
  const exported = (audio - video) * 1000;
  console.log("Export", { video, audio, deltaMs: exported });
  if (first < 0 || !(Math.abs(live) <= 50 && Math.abs(exported) <= 50)) process.exitCode = 1;
} finally {
  await browser.close();
}

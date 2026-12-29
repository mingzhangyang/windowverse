// U4: a recipient letter. The canvas occupies a measured stage slot,
// while the header and transport sit outside the picture.
import { Player } from "./player";
import { aspectValue, initialQualityLevel, readQualityEnv, stageBox } from "./editorState";
import { shareUrls } from "../sharing/share";
import { decodeSharedShow } from "../sharing/letter";
import { UnsupportedLetterVersion } from "../letter/document";
import type { ShowConfig } from "../engine/config/showConfig";
import { t } from "./i18n";
import { enlargedPixelBudget, fullBleedLayout, StageBleed } from "./fullBleed";
import { getTheme } from "../engine/themes/themes";
import { loadLetterFont } from "./letterFont";
import { applyChromeTheme } from "./chromeTheme";
import { letterChapter, revealCues, renderLetterPoster } from "./letterReveal";
import { ImageSaver } from "./saveImage";
import { openLetterDraft } from "./letterReply";
import { LetterSound } from "./sound";

/** U9: phones, tablets and short landscape screens get the full-bleed letter;
 *  so does native fullscreen everywhere. Desktop windows keep the framed stage. */
export const FULL_BLEED_QUERY = "(max-width: 760px), (max-height: 500px), (pointer: coarse)";

const $ = (id: string) => document.getElementById(id)!;
export interface PlayViewHandle { destroy(): void }

export async function bootPlayView(encoded: string | null, letter = false): Promise<PlayViewHandle> {
  document.title = t("brand");
  const canvas = $("stage") as HTMLCanvasElement;
  const stageWrap = $("stageWrap");
  const slot = $("playStageSlot");
  const header = $("playLetterHeader");
  const chrome = $("playChrome");
  const bigPlay = $("bigPlay") as HTMLButtonElement;
  const errorBox = $("playError");
  const toggleBtn = $("playToggle") as HTMLButtonElement;
  const replayBtn = $("playReplay") as HTMLButtonElement;
  const skipBtn = $("playSkip") as HTMLButtonElement;
  skipBtn.textContent = t("skipOpening");
  const fullscreenBtn = $("playFs") as HTMLButtonElement;
  const soundBtn = $("playSound") as HTMLButtonElement;
  const cta = $("playCta");
  const editBtn = $("playEdit");
  const seek = $("playSeek") as HTMLInputElement;
  const saveBtn = $("playSave") as HTMLButtonElement;
  const chapter = $("playChapter");
  const sender = $("playSender");
  let cues: ReturnType<typeof revealCues> | undefined;
  const imageSaver = new ImageSaver();
  let dragging = false;
  let resumeAfterDrag = false;
  let ready = false;
  // U6: the header names the letter only once the city has told it.
  const title = $("playTitle");
  let revealed = false;
  const reveal = (): void => {
    if (revealed) return;
    revealed = true;
    document.title = t("showTitle", { title: cfg.title });
    title.textContent = cfg.title;
    if (letter || cfg.sender) sender.textContent = signature;
    title.removeAttribute("aria-hidden");
    canvas.setAttribute("aria-label", t("stageLabel", { text: body }));
    title.classList.remove("concealed");
    cta.classList.remove("quiet");
    cta.classList.add("revealed");
  };
  function showError(message: string): void {
    ready = false;
    header.hidden = chrome.hidden = slot.hidden = bigPlay.hidden = true;
    $("loadingOverlay").classList.add("hidden");
    $("playErrorMsg").textContent = message;
    errorBox.hidden = false;
    $("playErrorBtn").focus();
  }
  $("playErrorBtn").addEventListener("click", () => { location.href = location.pathname; });
  let show: Awaited<ReturnType<typeof decodeSharedShow>>["performance"];
  let cfg: ShowConfig;
  let written: Awaited<ReturnType<typeof decodeSharedShow>>["letter"];
  let body: string;
  let readerTitle: string;
  try {
    if (!encoded) throw new Error(t("playNoConfig"));
    const shared = await decodeSharedShow(decodeURIComponent(encoded));
    cfg = shared.config;
    show = shared.performance;
    written = shared.letter;
    body = written?.paragraphs.map(p => p.text).join("\n") ?? cfg.scenes.map(s => s.text).join("");
    readerTitle = written ? written.recipient ?? "" : cfg.title === body ? "" : cfg.title;
  } catch (e) {
    console.warn("SkyLetter: share link could not be opened:", e);
    showError(e instanceof UnsupportedLetterVersion ? t("letterVersion") : encoded ? t("playCorrupt") : t("playEmpty"));
    return { destroy: () => {} };
  }

  document.title = t("showTitle", { title: t("posterKicker") });
  applyChromeTheme(cfg.theme);
  const urls = shareUrls(location.origin, location.pathname, decodeURIComponent(encoded));
  const reply = () => openLetterDraft("reply", cfg, written);
  const edit = () => openLetterDraft("copy", cfg, written);
  $("readerReply").addEventListener("click", reply);
  $("readerEdit").addEventListener("click", edit);
  $("envelope").classList.toggle("east", cfg.replyWindow === "east");
  const signature = "— " + (cfg.sender || t("anonymous"));
  const reader = $("letterReader") as HTMLDialogElement;
  let readingDuringLoad = false;
  const read = (): void => {
    if (!ready && !header.hidden) readingDuringLoad = true;
    if (ready) player.pause();
    $("readerTitle").textContent = readerTitle;
    $("readerText").textContent = body;
    $("readerSender").textContent = letter || cfg.sender ? signature : "";
    reader.showModal();
  };
  reader.addEventListener("close", () => {
    $("readerTitle").textContent = $("readerText").textContent = $("readerSender").textContent = "";
  });
  for (const id of ["openRead", "playRead", "errorRead"]) $(id).addEventListener("click", read);
  $("errorRead").hidden = false;

  const sound = LetterSound.supported
    ? new LetterSound(() => (ready ? player.engine : null), (on) => soundBtn.setAttribute("aria-pressed", String(on)))
    : null;
  sound?.setShow(show ?? undefined);
  if (!sound) soundBtn.hidden = $("openSound").hidden = true;
  if (letter) {
    // Do not request message-specific font slices or mount the stage until
    // the recipient chooses playback. Reading alone needs neither.
    $("loadingOverlay").classList.add("hidden");
    stageWrap.classList.add("letter-mode");
    stageWrap.dataset.chapter = "waiting";
    $("envelope").hidden = false;
    $("envelopeTitle").focus();
    await new Promise<void>(resolve => {
      $("openSilent").onclick = () => resolve();
      $("openSound").onclick = () => {
        try { sound?.enable(); } catch { soundBtn.hidden = true; }
        resolve();
      };
    });
    $("openSilent").onclick = $("openSound").onclick = null;
    $("envelope").hidden = true;
  }
  seek.hidden = !letter;
  $("playProgress").hidden = letter;
  if (letter) {
    cta.hidden = replayBtn.hidden = true;
  } else {
    title.textContent = cfg.title;
  }
  title.setAttribute("aria-hidden", "true");
  // U10: fetch only the serif slices the title uses, while the city plays.
  void loadLetterFont(cfg.title + (cfg.sender ?? ""));
  title.classList.add("concealed");
  cta.classList.add("quiet");
  slot.prepend(canvas);
  header.hidden = chrome.hidden = slot.hidden = false;
  toggleBtn.disabled = replayBtn.disabled = fullscreenBtn.disabled = soundBtn.disabled = true;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const player = new Player(canvas, {
    onStatus: s => {
      const percent = s.durationMs > 0 ? Math.max(0, Math.min(100, s.timeMs / s.durationMs * 100)) : 0;
      if (letter && ready && cues) {
        const current = letterChapter(s.elapsedMs, s.durationMs, cues, player.engine.openingMs);
        // Crossing the end during a drag is a preview, not a committed seek.
        const phase = dragging && current === "signed" && !revealed ? "afterglow" : current;
        if (stageWrap.dataset.chapter !== phase) {
          stageWrap.dataset.chapter = phase;
          chapter.textContent = t(phase);
        }
        if (!dragging) seek.value = String(Math.round(percent * 10));
        seek.style.setProperty("--progress", `${percent}%`);
        seek.setAttribute("aria-valuetext", `${t(phase)} · ${Math.round(percent)}%`);
      } else if (!letter) {
        $("playProgressFill").style.width = `${percent}%`;
        $("playProgress").setAttribute("aria-valuenow", String(Math.round(percent)));
      }
      if (ready && !dragging && s.durationMs > 0 && s.elapsedMs >= s.durationMs) reveal();
      const ended = letter && revealed && !player.engine.looping && s.timeMs >= s.durationMs;
      const playing = player.isPlayingIntent;
      const value = String(playing);
      const symbol = playing ? "⏸" : "▶";
      const label = t(playing ? "recipientPause" : "recipientPlay");
      if (toggleBtn.dataset.playing !== value) toggleBtn.dataset.playing = value;
      if (toggleBtn.textContent !== symbol) toggleBtn.textContent = symbol;
      if (toggleBtn.getAttribute("aria-label") !== label) toggleBtn.setAttribute("aria-label", label);
      bigPlay.hidden = !ready || playing || dragging || ended;
      const showSkip = ready && (letter || playing) && s.elapsedMs < player.engine.openingMs;
      if ((!showSkip && document.activeElement === skipBtn) ||
          (!letter && showSkip && document.activeElement === cta)) toggleBtn.focus();
      skipBtn.hidden = !showSkip;
      cta.hidden = letter ? !revealed : showSkip;
      editBtn.hidden = letter && !revealed;
      if (letter) {
        replayBtn.hidden = saveBtn.hidden = !revealed;
        if (ended && document.activeElement === toggleBtn) replayBtn.focus({ preventScroll: true });
        toggleBtn.hidden = ended;
      }
    },
  });
  player.onClock = sound?.sync;
  if (letter) player.statusEveryFrames = 3;
  player.aspectRatio = aspectValue(cfg.aspectRatio);
  const hint = initialQualityLevel("auto", readQualityEnv());
  if (hint !== null) {
    player.engine.quality.startLevel = hint;
    player.engine.quality.level = hint;
  }
  player.engine.lowMotion = motion.matches;
  stageWrap.classList.toggle("low-motion", !!cfg.playback.lowMotion);
  const bleedCanvas = $("playBleed") as HTMLCanvasElement;
  const theme = getTheme(cfg.theme);
  const bleed = new StageBleed(bleedCanvas, { seed: cfg.seed, starCount: theme.stars.count, starAlpha: theme.stars.maxAlpha }, () => player.engine.painting);
  const bleedMq = window.matchMedia(FULL_BLEED_QUERY);
  let bleeding = false;
  // The world city frames the text through its own lens: settle the stage
  // again when it takes the show, or hands it back.
  let world = false;
  player.engine.afterRender = () => {
    if (ready && world !== (player.engine.rendererBackend === "world")) {
      world = !world;
      requestAnimationFrame(applyLayout);
    }
    if (bleeding) bleed.paint(canvas);
  };
  const applyLayout = (): void => {
    world = player.engine.rendererBackend === "world";
    bleeding = bleedMq.matches || document.fullscreenElement === stageWrap;
    // Always measure the floating layout first, including when recovering
    // from a short, scrollable viewport. ResizeObserver sees the final layout.
    const scrollTop = stageWrap.scrollTop;
    document.body.classList.remove("play-bleed-scroll");
    document.body.classList.toggle("play-bleed", bleeding);
    slot.style.height = "";
    stageWrap.scrollTop = 0;
    const band = ready ? player.engine.textExtent() : null;
    // Where the text lives on the stage, for checks and debugging.
    if (band) canvas.dataset.textBand = [band.top, band.bottom, band.left, band.right].map((v) => v.toFixed(4)).join(",");
    if (bleeding) {
      const wrap = stageWrap.getBoundingClientRect();
      const headerH = header.hidden ? 0 : Math.max(0, header.getBoundingClientRect().bottom - wrap.top);
      const chromeH = chrome.hidden ? 0 : Math.max(0, wrap.bottom - chrome.getBoundingClientRect().top);
      const rect = fullBleedLayout(wrap.width, wrap.height, aspectValue(cfg.aspectRatio), headerH, chromeH, band);
      if (rect.scroll) {
        bleeding = false;
        document.body.classList.remove("play-bleed");
        document.body.classList.add("play-bleed-scroll");
        // Flow layout keeps the full title and transport reachable by scrolling.
        const box = stageBox(slot.clientWidth, Math.max(160, wrap.height), cfg.aspectRatio);
        slot.style.height = `${box.height}px`;
        canvas.style.left = canvas.style.top = bigPlay.style.left = bigPlay.style.top = "";
        canvas.style.width = `${box.width}px`;
        canvas.style.height = `${box.height}px`;
        bleed.layout(1, 1, null);
        stageWrap.scrollTop = scrollTop;
      } else {
        canvas.style.left = `${rect.x}px`;
        canvas.style.top = `${rect.y}px`;
        canvas.style.width = `${rect.width}px`;
        canvas.style.height = `${rect.height}px`;
        // The stage may be wider than the screen (enlarged): centre on the screen.
        bigPlay.style.left = `${Math.min(rect.x + rect.width, Math.max(rect.x, wrap.width / 2))}px`;
        bigPlay.style.top = `${rect.y + rect.height / 2}px`;
        bleed.layout(wrap.width, wrap.height, rect);
        // An enlarged stage keeps its cost near the unenlarged one: at most
        // 1.5× its actual pixels and never above the global canvas ceiling.
        player.maxPixels = rect.width > wrap.width + 1
          ? enlargedPixelBudget(wrap.width, aspectValue(cfg.aspectRatio), window.devicePixelRatio || 1)
          : undefined;
      }
    } else {
      // U10: the framed stage keeps the slot's padding free for its ring and shadow.
      const pad = getComputedStyle(slot);
      const box = stageBox(
        slot.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight),
        slot.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom),
        cfg.aspectRatio,
      );
      canvas.style.left = canvas.style.top = bigPlay.style.left = bigPlay.style.top = "";
      canvas.style.width = `${box.width}px`;
      canvas.style.height = `${box.height}px`;
      bleed.layout(1, 1, null);
    }
    if (!bleeding) player.maxPixels = undefined;
    player.fit();
    if (bleeding && ready) bleed.paint(canvas);
  };
  const ro = new ResizeObserver(applyLayout);
  ro.observe(stageWrap);
  ro.observe(header);
  ro.observe(chrome);
  bleedMq.addEventListener("change", applyLayout);
  applyLayout();

  const replay = (): void => {
    if (!ready) return;
    if (letter) {
      revealed = false;
      document.title = t("showTitle", { title: t("posterKicker") });
      title.textContent = sender.textContent = $("playSaveStatus").textContent = "";
      title.setAttribute("aria-hidden", "true");
      title.classList.add("concealed");
      canvas.setAttribute("aria-label", t("recipientStage"));
      cta.classList.remove("revealed");
    }
    player.replay();
    if (letter) toggleBtn.focus({ preventScroll: true });
  };
  const toggle = (): void => {
    if (!ready) return;
    if (player.isPlayingIntent) player.pause();
    else if (letter && !player.engine.looping && player.engine.elapsedMs >= player.engine.durationMs) replay();
    else { player.play(); player.emitStatus(); }
  };
  const beginDrag = (event: PointerEvent): void => {
    if (!ready || !event.isPrimary || event.button !== 0) return;
    dragging = true;
    resumeAfterDrag = player.isPlayingIntent;
    player.pause();
    seek.setPointerCapture(event.pointerId);
  };
  const scrub = (): void => {
    if (!ready) return;
    const target = seek.valueAsNumber / 1000 * player.engine.durationMs;
    if (!dragging && !player.engine.looping && target >= player.engine.durationMs) player.pause();
    player.seek(target);
  };
  const endDrag = (): void => {
    if (!dragging) return;
    dragging = false;
    if (resumeAfterDrag && !reader.open && (player.engine.looping || player.engine.elapsedMs < player.engine.durationMs)) player.play();
    player.emitStatus();
  };
  const save = async (): Promise<void> => {
    if (!ready || !revealed || !cues || saveBtn.disabled) return;
    saveBtn.disabled = true;
    const status = $("playSaveStatus");
    const { peak } = cues;
    const { reducedMotion } = player.engine;
    try {
      // The letter never changes on this page; its motion preference may.
      const result = await imageSaver.save(`letter:${reducedMotion}`, () => {
        status.textContent = t("savingPoster");
        return renderLetterPoster(cfg, peak, reducedMotion, urls.letterUrl);
      });
      status.textContent = !revealed ? "" : result === "saved" ? t("posterSaved")
        : result === "needsTap" ? t("posterReady") : "";
    } catch {
      status.textContent = revealed ? t("posterFailed") : "";
    } finally {
      saveBtn.disabled = false;
    }
  };
  const skip = (): void => { if (ready) player.skipOpening(); };
  const toggleSound = (): void => { if (ready) sound?.toggle(); };
  const fullscreen = (): void => {
    if (!ready) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void stageWrap.requestFullscreen?.().catch(() => {});
  };
  const motionChange = (): void => {
    player.engine.lowMotion = motion.matches;
    if (motion.matches && ready) {
      player.pause();
      player.engine.renderAt(player.engine.elapsedMs);
    }
  };
  canvas.addEventListener("click", toggle);
  bleedCanvas.addEventListener("click", toggle);
  bigPlay.addEventListener("click", toggle);
  toggleBtn.addEventListener("click", toggle);
  replayBtn.addEventListener("click", replay);
  saveBtn.addEventListener("click", save);
  seek.addEventListener("pointerdown", beginDrag);
  seek.addEventListener("input", scrub);
  seek.addEventListener("lostpointercapture", endDrag);
  window.addEventListener("blur", endDrag);
  skipBtn.addEventListener("click", skip);
  fullscreenBtn.addEventListener("click", fullscreen);
  soundBtn.addEventListener("click", toggleSound);
  document.addEventListener("fullscreenchange", applyLayout);
  cta.addEventListener("click", reply);
  editBtn.addEventListener("click", edit);
  motion.addEventListener("change", motionChange);

  function destroy(): void {
    ready = false;
    imageSaver.reset();
    ro.disconnect();
    document.removeEventListener("fullscreenchange", applyLayout);
    motion.removeEventListener("change", motionChange);
    canvas.removeEventListener("click", toggle);
    bleedCanvas.removeEventListener("click", toggle);
    bleedMq.removeEventListener("change", applyLayout);
    player.engine.afterRender = null;
    document.body.classList.remove("play-bleed", "play-bleed-scroll");
    slot.style.height = "";
    bigPlay.removeEventListener("click", toggle);
    toggleBtn.removeEventListener("click", toggle);
    replayBtn.removeEventListener("click", replay);
    saveBtn.removeEventListener("click", save);
    seek.removeEventListener("pointerdown", beginDrag);
    seek.removeEventListener("input", scrub);
    seek.removeEventListener("lostpointercapture", endDrag);
    window.removeEventListener("blur", endDrag);
    skipBtn.removeEventListener("click", skip);
    fullscreenBtn.removeEventListener("click", fullscreen);
    soundBtn.removeEventListener("click", toggleSound);
    sound?.destroy();
    cta.removeEventListener("click", reply);
    editBtn.removeEventListener("click", edit);
    player.destroy();
  }
  $("loadingOverlay").classList.remove("hidden");
  try {
    await player.load(cfg);
    if (letter && player.engine.schedule) cues = revealCues(player.engine.schedule);
    seek.disabled = false;
    ready = true;
    // The text band is known now: settle the stage against the chrome.
    applyLayout();
    toggleBtn.disabled = replayBtn.disabled = soundBtn.disabled = false;
    fullscreenBtn.disabled = typeof stageWrap.requestFullscreen !== "function";
    // Reading during font loading is also a pause request. Direct links
    // retain the old reduced-motion startup policy.
    if (!letter && (motion.matches || cfg.playback.lowMotion)) reveal();
    else if (!readingDuringLoad) player.play();
    player.emitStatus();
    if (letter && !readingDuringLoad) toggleBtn.focus({ preventScroll: true });
  } catch (e) {
    console.warn("SkyLetter: recipient render failed:", e);
    destroy();
    showError(t("recipientRenderFailed"));
  } finally {
    $("loadingOverlay").classList.add("hidden");
  }
  return { destroy };
}

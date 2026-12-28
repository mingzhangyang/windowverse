// Runs before the first paint, ahead of the app itself: a blank home page, or a
// reply not yet begun, opens on its still (index.html), not on the loading
// words, and has the still in the first frame of a reload. composer.ts keeps
// the class right from then on; main.ts drops it if another page opens after
// all. The stills' names come with the script tag (build/firstPaint.ts).
{
  let blank = !location.hash && !/[?&](classic|bench|blueprints=0)/.test(location.search);
  try {
    // A letter this tab was writing comes back on reload. A reply is kept as
    // letterDraft.ts keeps it.
    const { composition, letterDraft: reply } = history.state;
    let draft;
    if (reply?.kind === "reply" && reply.hash === location.hash) {
      draft = (JSON.parse(sessionStorage.getItem("skyletter.letter.v1." + reply.hash)) ?? reply.fallback)?.state ?? { letter: reply.base };
      blank = true;
    } else draft = JSON.parse(composition.raw);
    const { letter, expanded } = draft;
    if (expanded || letter.cityId !== "midnight-gold-v1" || letter.paragraphs.some((p) => p.text.trim())) blank = false;
  } catch { /* nothing to come back to */ }
  if (blank) {
    document.documentElement.classList.add("landing");
    const { tall, wide } = document.currentScript.dataset;
    const href = matchMedia("(max-aspect-ratio:1),(max-width:520px)").matches ? tall : wide;
    document.head.append(Object.assign(document.createElement("link"), { rel: "preload", as: "image", href }));
    // The still is lazy so that no other page fetches it. Lazy also means
    // after the first frame, so take that back before there is one.
    new MutationObserver((_, watch) => {
      const still = document.querySelector("#landingStill img");
      if (!still) return;
      still.loading = "eager";
      watch.disconnect();
    }).observe(document, { childList: true, subtree: true });
  }
}

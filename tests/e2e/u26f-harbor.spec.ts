import { expect, test } from "@playwright/test";

test("harbour beam crosses the sky above the letter, seeks and parks under reduced motion", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/experiments/u26f-world-city/?layout=harbor&height=360&view=fixed");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  await page.waitForFunction(() => "u26f" in window);
  const result = await page.evaluate(() => {
    const { world, canvas, engine } = (window as any).u26f;
    const frame = engine.frameAt(6000).frame;
    const { x, y, z } = world.world.beacon;
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext("2d")!;
    const capture = (ms: number, reduced = false, fog = 0) => {
      world.draw(frame, ms, "fixed", reduced, { kind: fog ? "fog" : "clear", intensity: fog });
      ctx.drawImage(canvas, 0, 0);
      return copy.toDataURL();
    };
    // Average the red channel along a short section of the projected
    // horizontal beam on either side, away from the lantern's own glow.
    const sample = (dx: number) => {
      const p = world.cam.project(x + dx, y, z, copy.width, copy.height);
      const data = ctx.getImageData(p.x - 8, p.y - 2, 16, 4).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i]!;
      return sum / 64;
    };
    const west = capture(6000);
    const left = sample(-160), right = sample(160);
    capture(2000);
    return {
      brighterLeft: left > sample(-160) + 5,
      brighterRight: sample(160) > right + 5,
      seek: west === capture(6000),
      fog: west !== capture(6000, false, .8),
      still: capture(2000, true) === capture(7000, true),
      draws: world.stats.draws,
    };
  });
  expect(result).toEqual({ brighterLeft: true, brighterRight: true, seek: true, fog: true, still: true, draws: 11 });
});

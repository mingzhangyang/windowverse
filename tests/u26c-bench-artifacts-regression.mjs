import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { saveArtifacts } from "../experiments/u26c-bench/artifacts.mjs";

const paths = ["canvas", "webgl", "layers", "three"];
const full = paths.map((path) => [path, "old"]);

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), "u26c-artifacts-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

for (const [name, report, stills] of [
  ["selected paths", { panes: { canvas: {} } }, [["canvas", "\x00\xff"]]],
  ["WebGL fallback", { runs: [{ path: "webgl", fallback: true }] }, full.filter(([path]) => path !== "webgl")],
  ["no stills", { panes: {} }, []],
]) {
  test(`repeated label replaces its still set: ${name}`, async (t) => {
    const dir = await tempDir(t);
    await saveArtifacts(dir, "device", { first: true }, full);
    await saveArtifacts(dir, "device-other", { other: true }, full);
    await saveArtifacts(dir, "device", report, stills);
    // Repeating the same subset also works when the stale files are absent.
    await saveArtifacts(dir, "device", report, stills);

    const expected = ["device.json", "device-other.json", ...stills.map(([path]) => `device-${path}.png`), ...paths.map((path) => `device-other-${path}.png`)];
    assert.deepEqual((await readdir(dir)).sort(), expected.sort());
    assert.deepEqual(JSON.parse(await readFile(join(dir, "device.json"), "utf8")), report);
    for (const [path, bytes] of stills) {
      assert.deepEqual(await readFile(join(dir, `device-${path}.png`)), Buffer.from(bytes, "latin1"));
    }
    assert.deepEqual(JSON.parse(await readFile(join(dir, "device-other.json"), "utf8")), { other: true });
    for (const path of paths) assert.equal(await readFile(join(dir, `device-other-${path}.png`), "utf8"), "old");
  });
}

test("unknown still path is rejected before replacing existing artifacts", async (t) => {
  const dir = await tempDir(t);
  await saveArtifacts(dir, "device", { first: true }, full);
  await assert.rejects(saveArtifacts(dir, "device", {}, [["unknown", "new"]]), /unknown still path/);
  assert.deepEqual(JSON.parse(await readFile(join(dir, "device.json"), "utf8")), { first: true });
  assert.deepEqual((await readdir(dir)).sort(), ["device.json", ...paths.map((path) => `device-${path}.png`)].sort());
});

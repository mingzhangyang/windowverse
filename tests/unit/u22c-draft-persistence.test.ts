import { expect, it } from "vitest";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { sanitizeState, stateFromConfig, configFromState, serializeDraft, parseDraft } from "../../src/app/editorState";

it("preserves supported matrix detail and the isolated base on invalid input", () => {
  const base = createDefaultShowConfig();
  base.typography.matrixSize = 32;
  const defaults = stateFromConfig(base);
  for (const matrixSize of [16, 24, 32]) {
    const state = sanitizeState({ ...defaults, matrixSize }, defaults)!;
    expect(state.matrixSize).toBe(matrixSize);
    expect(parseDraft(serializeDraft(state))?.matrixSize).toBe(matrixSize);
    const result = configFromState(state, base);
    expect(result.ok && result.config.typography.matrixSize).toBe(matrixSize);
  }
  for (const matrixSize of [undefined, null, "16", NaN, Infinity, 17]) {
    expect(sanitizeState({ matrixSize }, defaults)?.matrixSize).toBe(32);
  }
  expect(sanitizeState({ text: "" }, defaults)?.text).toBe("");
  expect(defaults.matrixSize).toBe(32);
});

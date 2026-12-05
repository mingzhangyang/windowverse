// Experimental bundle only. The sky plate is decoded before an engine is
// constructed; no fetch, promises or decoding in the renderer's hot loop.
let assets = null;
export function setPilotAssets(value) { assets = value; }
export function pilotAssets(theme) { return theme.id === "midnight-gold" ? assets : null; }

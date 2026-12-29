// Painting takes a second or two of plain arithmetic: off the main thread.
import { paintPicture } from "./picture";
import type { Town } from "./town";

const port = globalThis as unknown as {
  onmessage: ((e: MessageEvent<{ theme: string; town: Town; scale: number }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};
port.onmessage = ({ data: { theme, town, scale } }) => {
  const painted = paintPicture(theme, town, scale);
  port.postMessage(painted, [painted.data.buffer]);
};

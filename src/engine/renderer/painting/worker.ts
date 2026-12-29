// Painting takes a second or two of plain arithmetic: off the main thread.
import { paintPicture } from "./picture";
import type { View } from "./scene";
import type { Town } from "./town";

const port = globalThis as unknown as {
  onmessage: ((e: MessageEvent<{ theme: string; town: Town; scale: number; view?: View }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};
port.onmessage = ({ data: { theme, town, scale, view } }) => {
  const painted = paintPicture(theme, town, scale, view);
  port.postMessage(painted, [painted.data.buffer]);
};

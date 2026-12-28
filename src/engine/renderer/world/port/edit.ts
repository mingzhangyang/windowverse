/** Fail at module load if a shared shader lost a required insertion point. */
export function edit(source: string, from: string, to: string) {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error(`harbour shader changed: ${from.slice(0, 80)}`);
  return parts.join(to);
}

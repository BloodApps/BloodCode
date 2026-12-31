/** Points the paths in stored JSON at the folders that were moved when BloodRunner became BloodCode. */
export function relocate(json: string, moves: [string, string][]): string {
  let out = json;
  for (const [old, now] of moves) {
    const from = JSON.stringify(old).slice(1, -1);
    const to = JSON.stringify(now).slice(1, -1);
    // Only the folder itself and what is in it, not a folder whose name starts the same.
    for (const end of ['/', '\\\\', '"']) out = out.split(from + end).join(to + end);
  }
  return out;
}

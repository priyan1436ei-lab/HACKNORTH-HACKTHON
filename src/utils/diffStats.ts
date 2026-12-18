// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
/** Counts added and removed diff lines from a unified patch string, ignoring file headers. */
export function computeDiffStats(diffText: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) added += 1;
    else if (line.startsWith('-') && !line.startsWith('---')) removed += 1;
  }
  return { added, removed };
}

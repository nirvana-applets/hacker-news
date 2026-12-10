/**
 * How many thread parts a discussion shows, per page key. A history entry's screen remounts when
 * the person comes back to it, so the count lives here rather than in the screen: Back then shows
 * the same parts, and scroll memory can put the position back. Only the most recently shown
 * `max` discussions keep a count; any other starts at the first part again.
 */
export interface PartCounts {
  /** The parts shown for `key`, 1 when none was kept. */
  get(key: string | null): number;
  set(key: string, count: number): void;
  clear(): void;
}

export function createPartCounts(max: number): PartCounts {
  const counts = new Map<string, number>();
  return {
    get(key) {
      return (key !== null && counts.get(key)) || 1;
    },
    set(key, count) {
      counts.delete(key);
      if (count <= 1) return;
      counts.set(key, count);
      while (counts.size > max) counts.delete(counts.keys().next().value!);
    },
    clear() {
      counts.clear();
    },
  };
}

/** The applet's part counts, cleared with the stores when HN shows another account. */
export const shownParts = createPartCounts(50);

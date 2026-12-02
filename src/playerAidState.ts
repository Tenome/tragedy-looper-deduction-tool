import { browser } from '$app/environment';
import { writable, type Readable } from 'svelte/store';

/** Marks of the player aid: cell id -> index of the selected state (0 = empty). */
export type PlayerAidMarks = Record<string, number>;

export type PlayerAidStore = Readable<PlayerAidMarks> & {
  setMark(cellId: string, state: number): void;
  clear(): void;
  /** Reverts the last change (mark or reset). Does nothing when there is nothing to undo. */
  undo(): void;
};

const storagePrefix = 'tragedyLooperPlayerAid:';

function hash(text: string): string {
  // djb2, good enough to tell scripts apart
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

/** Identifies one concrete script setup, so every script keeps its own marks. */
export function playerAidKey(setup: {
  tragedySet: string;
  cast: readonly string[];
  incidents: readonly unknown[];
  specialRules: readonly string[];
}): string {
  return hash(
    JSON.stringify([
      setup.tragedySet,
      [...setup.cast].sort(),
      setup.incidents,
      setup.specialRules.filter((x) => x.length > 0),
    ])
  );
}

function read(key: string): PlayerAidMarks {
  if (!browser) return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storagePrefix + key) ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter(([, v]) => Number.isInteger(v) && (v as number) > 0)
      ) as PlayerAidMarks;
    }
  } catch {
    // corrupt data: start fresh
  }
  return {};
}

function write(key: string, marks: PlayerAidMarks) {
  if (!browser) return;
  try {
    if (Object.keys(marks).length == 0) {
      window.localStorage.removeItem(storagePrefix + key);
    } else {
      window.localStorage.setItem(storagePrefix + key, JSON.stringify(marks));
    }
  } catch {
    // storage full or unavailable: marks just stay in memory
  }
}

export function createPlayerAidStore(key: string): PlayerAidStore {
  const { subscribe, update, set } = writable<PlayerAidMarks>(read(key));
  // snapshots of earlier states, only kept in memory
  const history: PlayerAidMarks[] = [];
  const remember = (marks: PlayerAidMarks) => {
    history.push(marks);
    if (history.length > 200) history.shift();
  };
  return {
    subscribe,
    setMark(cellId, state) {
      update((marks) => {
        remember(marks);
        const next = { ...marks };
        if (state > 0) next[cellId] = state;
        else delete next[cellId];
        write(key, next);
        return next;
      });
    },
    clear() {
      update((marks) => {
        remember(marks);
        return marks;
      });
      write(key, {});
      set({});
    },
    undo() {
      const previous = history.pop();
      if (previous) {
        write(key, previous);
        set(previous);
      }
    },
  };
}

/** Which loop and day the group is currently in. */
export type PlayerAidTracker = { loop: number; day: number };

export type TrackerStore = Readable<PlayerAidTracker> & {
  nextDay(): void;
  previousDay(): void;
  nextLoop(): void;
  reset(): void;
};

const trackerPrefix = 'tragedyLooperPlayerAidTracker:';

export function createTrackerStore(key: string): TrackerStore {
  let initial: PlayerAidTracker = { loop: 1, day: 1 };
  if (browser) {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(trackerPrefix + key) ?? 'null');
      if (parsed && Number.isInteger(parsed.loop) && Number.isInteger(parsed.day)) {
        initial = { loop: Math.max(1, parsed.loop), day: Math.max(1, parsed.day) };
      }
    } catch {
      // ignore corrupt data
    }
  }
  const { subscribe, update, set } = writable<PlayerAidTracker>(initial);
  const save = (t: PlayerAidTracker) => {
    if (!browser) return t;
    try {
      if (t.loop === 1 && t.day === 1) window.localStorage.removeItem(trackerPrefix + key);
      else window.localStorage.setItem(trackerPrefix + key, JSON.stringify(t));
    } catch {
      // storage unavailable
    }
    return t;
  };
  return {
    subscribe,
    nextDay: () => update((t) => save({ ...t, day: t.day + 1 })),
    previousDay: () => update((t) => save({ ...t, day: Math.max(1, t.day - 1) })),
    nextLoop: () => update((t) => save({ loop: t.loop + 1, day: 1 })),
    reset: () => set(save({ loop: 1, day: 1 })),
  };
}

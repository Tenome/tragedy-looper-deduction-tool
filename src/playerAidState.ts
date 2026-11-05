import { browser } from '$app/environment';
import { writable, type Readable } from 'svelte/store';

/** Marks of the player aid: cell id -> index of the selected state (0 = empty). */
export type PlayerAidMarks = Record<string, number>;

export type PlayerAidStore = Readable<PlayerAidMarks> & {
  setMark(cellId: string, state: number): void;
  clear(): void;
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
  return {
    subscribe,
    setMark(cellId, state) {
      update((marks) => {
        const next = { ...marks };
        if (state > 0) next[cellId] = state;
        else delete next[cellId];
        write(key, next);
        return next;
      });
    },
    clear() {
      write(key, {});
      set({});
    },
  };
}

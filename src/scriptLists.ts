import { browser } from '$app/environment';
import { writable, type Readable } from 'svelte/store';
import { zip, unzip } from 'gzip-js';
import type { Script } from './scripts.g';

/**
 * Custom lists of scripts ("Scripts I think are good", "Next game night", …).
 *
 * Lists are kept in the browser (localStorage) and can be shared with a link that carries the
 * list name and its scripts in the query string; the site is static, so there is no server copy.
 *
 * A script is referenced by a compact id: its catalog number when it has one (e.g. `BTX-F-001`),
 * otherwise `title|creator`. Ids of scripts that no longer exist are kept, so a list survives a
 * renamed or temporarily missing script and the entry can still be shown and removed.
 */
export type ScriptList = {
    id: string;
    name: string;
    scripts: string[];
};

const storageKey = 'tragedyLooperScriptLists';

/** Query parameter of a shared list as readable text: name and ids separated by newlines. */
export const sharedListParameter = 'list';
/** Query parameter of a shared list as base64url encoded gzip of the same text. */
export const sharedListZipParameter = 'listz';

export function scriptId(script: Pick<Script, 'title' | 'creator' | 'catalogNumber'>): string {
    return script.catalogNumber && script.catalogNumber.length > 0
        ? script.catalogNumber
        : `${script.title}|${script.creator}`;
}

/**
 * Finds the script of an id among the given scripts. Falls back to the title alone, so a list
 * still finds a script after it got a catalog number or its creator was corrected.
 */
export function findScript<T extends Pick<Script, 'title' | 'creator' | 'catalogNumber'>>(
    id: string,
    scripts: readonly T[]
): T | undefined {
    const exact = scripts.find((s) => scriptId(s) === id || s.catalogNumber === id);
    if (exact) {
        return exact;
    }
    const separator = id.lastIndexOf('|');
    const title = separator >= 0 ? id.substring(0, separator) : id;
    const creator = separator >= 0 ? id.substring(separator + 1) : undefined;
    return (
        scripts.find((s) => s.title === title && s.creator === creator) ??
        scripts.find((s) => s.title === title)
    );
}

/** Text shown for an id whose script was not found. */
export function describeMissingScript(id: string): string {
    const separator = id.lastIndexOf('|');
    return separator >= 0 ? `${id.substring(0, separator)} (${id.substring(separator + 1)})` : id;
}

function isScriptList(obj: unknown): obj is ScriptList {
    return (
        typeof obj === 'object' &&
        obj !== null &&
        'id' in obj &&
        typeof obj.id === 'string' &&
        'name' in obj &&
        typeof obj.name === 'string' &&
        'scripts' in obj &&
        Array.isArray(obj.scripts) &&
        obj.scripts.every((x) => typeof x === 'string')
    );
}

function load(): ScriptList[] {
    if (!browser) {
        return [];
    }
    const data = window.localStorage.getItem(storageKey);
    if (!data) {
        return [];
    }
    try {
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed.filter(isScriptList) : [];
    } catch (error) {
        return [];
    }
}

function save(lists: ScriptList[]) {
    if (!browser) {
        return;
    }
    window.localStorage.setItem(storageKey, JSON.stringify(lists));
}

const store = writable<ScriptList[]>(load());

if (browser) {
    // keep several open tabs in sync
    window.addEventListener('storage', (event) => {
        if (event.key === storageKey) {
            store.set(load());
        }
    });
}

/** All lists saved in this browser. */
export const scriptLists: Readable<ScriptList[]> = { subscribe: store.subscribe };

function update(change: (lists: ScriptList[]) => ScriptList[]) {
    store.update((lists) => {
        const result = change(lists);
        save(result);
        return result;
    });
}

function newId(): string {
    return `${Date.now().toString(36)}${Math.random().toString(36).substring(2, 7)}`;
}

/** Returns `name`, or `name (2)`, `name (3)`, … when a list with that name already exists. */
export function uniqueListName(name: string, lists: readonly ScriptList[]): string {
    const names = new Set(lists.map((x) => x.name));
    if (!names.has(name)) {
        return name;
    }
    let i = 2;
    while (names.has(`${name} (${i})`)) {
        i++;
    }
    return `${name} (${i})`;
}

export function createList(name: string, scripts: string[] = []): ScriptList {
    const list: ScriptList = { id: newId(), name: name.trim(), scripts: [...new Set(scripts)] };
    update((lists) => [...lists, list]);
    return list;
}

export function renameList(id: string, name: string) {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
        return;
    }
    update((lists) => lists.map((x) => (x.id === id ? { ...x, name: trimmed } : x)));
}

export function deleteList(id: string) {
    update((lists) => lists.filter((x) => x.id !== id));
}

export function addToList(id: string, script: string) {
    update((lists) =>
        lists.map((x) =>
            x.id === id && !x.scripts.includes(script) ? { ...x, scripts: [...x.scripts, script] } : x
        )
    );
}

export function removeFromList(id: string, script: string) {
    update((lists) =>
        lists.map((x) => (x.id === id ? { ...x, scripts: x.scripts.filter((s) => s !== script) } : x))
    );
}

export function moveInList(id: string, script: string, direction: -1 | 1) {
    update((lists) =>
        lists.map((x) => {
            if (x.id !== id) {
                return x;
            }
            const index = x.scripts.indexOf(script);
            const target = index + direction;
            if (index < 0 || target < 0 || target >= x.scripts.length) {
                return x;
            }
            const scripts = [...x.scripts];
            [scripts[index], scripts[target]] = [scripts[target], scripts[index]];
            return { ...x, scripts };
        })
    );
}

// ---- sharing ----

function toBase64Url(bytes: Uint8Array | number[]): string {
    let binary = '';
    for (const b of bytes) {
        binary += String.fromCharCode(b);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Newlines cannot be part of a name or id, so they separate the entries. */
function toText(name: string, scripts: readonly string[]): string {
    return [name, ...scripts].map((x) => x.replace(/[\r\n]+/g, ' ')).join('\n');
}

/**
 * Query string (starting with `?`) that carries a list. The readable form is used unless the
 * gzipped form is shorter, which is the case for long lists and non-latin titles.
 */
export function shareQuery(list: Pick<ScriptList, 'name' | 'scripts'>): string {
    const text = toText(list.name, list.scripts);
    const raw = `?${sharedListParameter}=${encodeURIComponent(text)}`;
    const zipped = `?${sharedListZipParameter}=${toBase64Url(zip(new TextEncoder().encode(text), { level: 9 }))}`;
    return zipped.length < raw.length ? zipped : raw;
}

/** Reads a shared list from the query string, `undefined` when there is none or it is broken. */
export function parseSharedList(params: URLSearchParams): Pick<ScriptList, 'name' | 'scripts'> | undefined {
    let text: string | null = params.get(sharedListParameter);
    const zipped = params.get(sharedListZipParameter);
    if (text === null && zipped !== null) {
        try {
            text = new TextDecoder('utf-8').decode(new Uint8Array(unzip(fromBase64Url(zipped))));
        } catch (error) {
            console.error('Could not read shared list', error);
            return undefined;
        }
    }
    if (text === null) {
        return undefined;
    }
    const [name, ...scripts] = text.split('\n');
    return {
        name: name.trim().length > 0 ? name.trim() : 'Shared list',
        scripts: [...new Set(scripts.map((x) => x.trim()).filter((x) => x.length > 0))],
    };
}

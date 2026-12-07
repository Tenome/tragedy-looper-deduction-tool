// Helpers for the "scripts spreadsheet" workflow (see scripts/spreadsheet.ts).
import fs from 'fs';
import * as data from '../../src/data';

// ---------------------------------------------------------------------------------------------
// CSV (RFC 4180, utf-8 with BOM, CRLF rows, LF inside cells like Excel writes it)
// ---------------------------------------------------------------------------------------------
export type Sheet = { header: string[]; rows: string[][] };

export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function stringifyCsv(rows: string[][]): string {
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

export function readSheet(file: string): Sheet {
  const rows = parseCsv(fs.readFileSync(file, 'utf-8'));
  const header = rows[0];
  return { header, rows: rows.slice(1).map((r) => header.map((_, i) => r[i] ?? '')) };
}

export function writeSheet(file: string, sheet: Sheet) {
  fs.writeFileSync(file, stringifyCsv([sheet.header, ...sheet.rows]), 'utf-8');
}

export type Row = Record<string, string>;
export const rowOf = (sheet: Sheet, r: string[]): Row =>
  Object.fromEntries(sheet.header.map((h, i) => [h, (r[i] ?? '').trim()]));

/** Makes sure a column exists (appended at the end). */
export function ensureColumn(sheet: Sheet, name: string) {
  if (sheet.header.includes(name)) return;
  sheet.header.push(name);
  sheet.rows.forEach((r) => r.push(''));
}

export function setCells(sheet: Sheet, r: string[], values: Record<string, string>) {
  for (const [k, v] of Object.entries(values)) {
    ensureColumn(sheet, k);
    r[sheet.header.indexOf(k)] = v;
  }
}

// ---------------------------------------------------------------------------------------------
// Names -> ids
// ---------------------------------------------------------------------------------------------
export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, '');

type Named = { name: string };
function nameMap(lookup: Record<string, Named>, aliases: Record<string, string> = {}) {
  const map = new Map<string, string>();
  for (const [id, v] of Object.entries(lookup)) {
    const key = norm(v.name);
    if (!map.has(key)) map.set(key, id);
    map.set(norm(id), map.get(norm(id)) ?? id);
  }
  for (const [alias, id] of Object.entries(aliases)) map.set(norm(alias), id);
  return map;
}

/** Names the spreadsheet (and the fan wiki) use that differ from the names on the site. */
const aliases = {
  characters: { 'Girl Student': 'girlStudent', 'Rich Student': 'richStudent', AI: 'ai' } as Record<string, string>,
  roles: {} as Record<string, string>,
  // 'Zombie Powder' (ゾンビパウダー) is the name Script Collection I uses for Haunted Stage's Zombie Apocalypse
  plots: { 'Jekyll and Hyd': 'jekyllHyde', 'Zombie Powder': 'zombieApocalypse' } as Record<string, string>,
  incidents: {} as Record<string, string>,
};

export const maps = {
  characters: nameMap((data as any).charactersLookup, aliases.characters),
  roles: nameMap((data as any).rolesLookup, aliases.roles),
  plots: nameMap((data as any).plotsLookup, aliases.plots),
  incidents: nameMap((data as any).incidentsLookup, aliases.incidents),
  tragedys: nameMap((data as any).tragedysLookup),
};
export const lookups = {
  characters: (data as any).charactersLookup as Record<string, any>,
  roles: (data as any).rolesLookup as Record<string, any>,
  plots: (data as any).plotsLookup as Record<string, any>,
  incidents: (data as any).incidentsLookup as Record<string, any>,
  tragedys: (data as any).tragedysLookup as Record<string, any>,
};

export const locations = ['Hospital', 'Shrine', 'City', 'School'];
const locationOf = (s: string) => locations.find((l) => norm(l) === norm(s));

/** Parses "['Twisted Truth', {'Extra Plot': 'X'}]" style cells (python repr) into JSON. */
export function parsePythonish(s: string): unknown | undefined {
  try {
    return JSON.parse(s.replace(/'/g, '"'));
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Row -> script
// ---------------------------------------------------------------------------------------------
export type Issue = { level: 'error' | 'warn'; message: string };
export type Generated = {
  /** false = the row cannot be turned into a script without a human (see issues) */
  ok: boolean;
  script: any;
  issues: Issue[];
};

export function normalizeSerial(s: string) {
  return s.trim().toUpperCase();
}

/** Splits "Godly Being (∞ 2)" into the bare name and its parenthesised parts. */
export function splitParens(cell: string): { name: string; extras: string[] } {
  const extras: string[] = [];
  const name = cell
    .replace(/\(([^)]*)\)/g, (_, inner: string) => {
      extras.push(...inner.split(/[,，]/).map((x) => x.trim()).filter(Boolean));
      return '';
    })
    .trim();
  return { name, extras };
}

/** Dual role ids ("a|b") that plots ask for. */
const dualRoleIds = [
  ...new Set(
    Object.values(lookups.plots).flatMap((p: any) => Object.keys(p.roles ?? {}).filter((k) => k.includes('|')))
  ),
];

/** "Key Person/Brain", "Brain, Key Person" ... → the dual role id the site uses, if a plot defines it. */
function dualRoleOf(cell: string): string | undefined {
  const parts = cell.split(/[\/|,]/).map((x) => x.trim()).filter(Boolean);
  if (parts.length !== 2) return undefined;
  // "Gossiper" in the sheet is the Gossip role of the Plaguebringer
  const candidates = parts.map((p) => {
    const id = maps.roles.get(norm(p));
    return [id, p.toLowerCase() === 'gossiper' ? 'gossip' : undefined].filter((x): x is string => !!x);
  });
  return dualRoleIds.find((d) => {
    const [a, b] = d.split('|');
    return (candidates[0].includes(a) && candidates[1].includes(b)) || (candidates[0].includes(b) && candidates[1].includes(a));
  });
}

export function rowToScript(row: Row): Generated {
  const issues: Issue[] = [];
  const err = (m: string) => issues.push({ level: 'error', message: m });
  const warn = (m: string) => issues.push({ level: 'warn', message: m });

  const script: any = { title: row.title };
  if (row.creator) script.creator = row.creator;
  if (row.SourceURL) script.source = row.SourceURL;
  {
    // loops (most = easy first) paired with the difficulties of the same position
    const loops = [row.loopsEasy, row.loopsHard].filter((x, i, a) => x && /^\d+$/.test(x) && Number(x) <= 99 && a.indexOf(x) === i).map(Number);
    const dif = (row.difficulty ?? '').split(/[ /]+/).filter((x) => /^\d$/.test(x)).map(Number);
    if (loops.length) script.difficultySets = loops.map((n, i) => { const d = dif.length === loops.length ? dif[i] : dif.length === 1 ? dif[0] : undefined; return d === undefined ? { numberOfLoops: n } : { numberOfLoops: n, difficulty: d }; });
  }
  if (row.scriptSerial) script.catalogNumber = normalizeSerial(row.scriptSerial);
  if (row.box && row.setNumber && Number.isFinite(Number(row.setNumber))) {
    script.set = [{ name: row.box, number: Number(row.setNumber) }];
  }

  // ---- tragedy set -------------------------------------------------------------------------
  const tragedyId = maps.tragedys.get(norm(row.tragedySet ?? ''));
  if (!tragedyId) {
    err(`unknown tragedy set "${row.tragedySet}"`);
    return { ok: false, script, issues };
  }
  script.tragedySet = tragedyId;
  const tragedy = lookups.tragedys[tragedyId];
  // Unvoiced Malice re-uses many names with its own rules ("Agitator", "Troublemaker", ...): its versions have a "UM" id suffix
  const um = <T extends string | undefined>(id: T, lookup: Record<string, unknown>): T =>
    (tragedyId === 'unvoicedMalice' && id && `${id}UM` in lookup ? `${id}UM` : id) as T;
  if (row.daysPerLoop) script.daysPerLoop = Number(row.daysPerLoop);
  else err('daysPerLoop is empty');

  // ---- plots -------------------------------------------------------------------------------
  const plot = (cell: string): unknown | undefined => {
    if (!cell) return undefined;
    if (cell.startsWith('[')) {
      const parsed = parsePythonish(cell) as [string, Record<string, string>] | undefined;
      if (!Array.isArray(parsed) || typeof parsed[0] !== 'string') {
        err(`cannot read plot "${cell}"`);
        return undefined;
      }
      const id = um(maps.plots.get(norm(parsed[0])), lookups.plots);
      if (!id) {
        err(`unknown plot "${parsed[0]}"`);
        return undefined;
      }
      const options = Object.fromEntries(
        Object.entries(parsed[1] ?? {}).map(([k, v]) => {
          if (k === 'Extra Plot') {
            const extra = maps.plots.get(norm(v));
            if (!extra) err(`unknown extra plot "${v}"`);
            return [k, extra ?? v];
          }
          return [k, v];
        })
      );
      return [id, options];
    }
    const id = um(maps.plots.get(norm(cell)), lookups.plots);
    if (!id) err(`unknown plot "${cell}"`);
    return id;
  };
  const main = plot(row.mainPlot);
  script.mainPlot = main === undefined ? [] : [main];
  script.subPlots = [row['SubPlot 1'], row['SubPlot 2']].map(plot).filter((p) => p !== undefined);
  if (main === undefined) err('mainPlot is empty');

  // ---- cast --------------------------------------------------------------------------------
  const cast: Record<string, unknown> = {};
  // the sheet has 12 cast columns, scripts with more characters add "Cast 13 ID", ... columns
  const castCount = Math.max(12, ...Object.keys(row).map((k) => Number(k.match(/^Cast (\d+) ID$/)?.[1] ?? 0)));
  for (let n = 1; n <= castCount; n++) {
    const idCell = row[`Cast ${n} ID`];
    const roleCell = row[`Cast ${n} Role`];
    if (!idCell && !roleCell) continue;
    if (!idCell || !roleCell) {
      err(`Cast ${n}: needs both ID and role`);
      continue;
    }
    const { name: charName, extras: charExtras } = splitParens(idCell);
    const characterId = maps.characters.get(norm(charName));
    if (!characterId) {
      err(`Cast ${n}: unknown character "${charName}"`);
      continue;
    }
    const params: Record<string, string | number> = {};
    const specs: string[] = (lookups.characters[characterId]?.scriptSpecified ?? []).map((s: any) => s.name);
    const roleParams: Record<string, string> = {};
    const handleExtra = (extra: string, fromRole: boolean) => {
      let m: RegExpMatchArray | null;
      if (/^haunted stage$/i.test(extra)) {
        // "Ghost (Haunted Stage)": resolved to the set's own role below
      }
      else if ((m = extra.match(/^∞\s*(\d+)$/))) params['enters on loop'] = Number(m[1]);
      else if ((m = extra.match(/^day\s*(\d+)$/i))) params['enters on day'] = Number(m[1]);
      else if ((m = extra.match(/^turf:\s*(.+)$/i)) && locationOf(m[1])) params['Turf'] = locationOf(m[1])!;
      else if ((m = extra.match(/^(?:X\s*=|Paranoia Limit:?)\s*(\d+)$/i)) && specs.includes('Paranoia Limit')) params['Paranoia Limit'] = Number(m[1]);
      else if (locationOf(extra) && (characterId === 'sennin' || characterId === 'henchman')) warn(`Cast ${n}: ${charName}'s start location "${extra}" cannot be written in a script (put it in the special rules)`);
      else if (locationOf(extra)) {
        if (characterId === 'boss') params['Turf'] = locationOf(extra)!;
        else err(`Cast ${n}: location "${extra}" on ${charName} has no meaning (only the Boss has a turf)`);
      } else err(`Cast ${n}: cannot interpret "(${extra})"${fromRole ? ' in the role' : ''}`);
    };
    charExtras.forEach((e) => handleExtra(e, false));

    // role: "Name", "Name (Location)", or python repr ['Animus', {'world': 'normal'}]
    let roleId: string | undefined;
    if (roleCell.startsWith('[')) {
      const parsed = parsePythonish(roleCell) as [string, Record<string, string>] | undefined;
      roleId = Array.isArray(parsed) ? maps.roles.get(norm(parsed[0])) : undefined;
      if (!roleId) err(`Cast ${n}: cannot read role ${roleCell}`);
      else Object.assign(roleParams, parsed![1] ?? {});
    } else {
      const { name, extras } = splitParens(roleCell);
      extras.forEach((e) => handleExtra(e, true));
      if (/[\/|,]/.test(name)) {
        // A character that shifts between two roles (Another Horizon R) uses the dual role id of the
        // plot that asks for it, e.g. "keyPerson|brain".
        roleId = dualRoleOf(name);
        if (!roleId) err(`Cast ${n}: role "${name}" lists alternatives, which a site script cannot express`);
      } else if (name.startsWith('SEP')) {
        err(`Cast ${n}: cannot read role "${roleCell}"`);
      } else {
        roleId = maps.roles.get(norm(name));
        if (!roleId) err(`Cast ${n}: unknown role "${name}"`);
      }
    }
    if (!roleId) continue;
    roleId = um(roleId, lookups.roles);
    if (roleId === 'marionette' && /horizon|ahr/i.test(String(tragedyId))) roleId = 'marionetteAHR';
    if (roleId === 'gossiper' && /horizon|ahr/i.test(String(tragedyId))) roleId = 'gossip';
    if (/haunted/i.test(String(tragedyId))) {
      // Haunted Stage has its own Nightmare, Ghost, Vampire, Werewolf and Zombie ("Ghost (Haunted Stage)")
      const own = [`${roleId}Haunted`, `${roleId[0].toUpperCase()}${roleId.slice(1)}Haunted`].find((x) => x in lookups.roles);
      if (own) roleId = own;
    }
    if (characterId in cast) err(`Cast ${n}: ${charName} is in the cast twice`);

    for (const spec of lookups.characters[characterId]?.scriptSpecified ?? []) {
      if (!(spec.name in params)) {
        if (spec.name !== 'Turf' && row.specialRules) {
          warn(`Cast ${n}: ${charName} has no "${spec.name}", the special rules decide that`);
          continue;
        }
        err(`Cast ${n}: ${charName} needs "${spec.name}" in the script (write it like "${charName} (${spec.name === 'enters on loop' ? '∞ 2' : spec.name === 'enters on day' ? 'Day 2' : 'Turf: Hospital'})")`);
      }
    }
    const allParams = { ...params, ...roleParams };
    cast[characterId] = Object.keys(allParams).length > 0 ? [roleId, allParams] : roleId;
  }
  script.cast = cast;
  if (Object.keys(cast).length === 0) err('the cast is empty');

  // ---- incidents ---------------------------------------------------------------------------
  const incidents: any[] = [];
  for (let n = 1; n <= 10; n++) {
    const incCell = row[`Incident ${n}`];
    const day = row[`Day ${n}`];
    const culpritCell = row[`Culprit ${n} ID`];
    if (!incCell && !day && !culpritCell) continue;
    if (!incCell || !day) {
      err(`Incident ${n}: needs a day and an incident`);
      continue;
    }
    let incident: string | string[] | undefined;
    if (incCell.startsWith('[')) {
      const parsed = parsePythonish(incCell) as string[] | undefined;
      const ids = Array.isArray(parsed) ? parsed.map((x) => um(maps.incidents.get(norm(x)), lookups.incidents)) : [];
      if (ids.length === 0 || ids.some((x) => !x)) err(`Incident ${n}: cannot read ${incCell}`);
      else incident = ids as string[];
    } else {
      incident = um(maps.incidents.get(norm(incCell)), lookups.incidents);
      if (!incident) err(`Incident ${n}: unknown incident "${incCell}"`);
    }
    if (!incident) continue;

    const entry: any = { day: Number(day), incident };
    const real = Array.isArray(incident) ? incident[incident.length - 1] : incident;
    if (!(tragedy.incidents as string[]).includes(real)) entry.notTragedySpecified = true;
    if (culpritCell) {
      const { name } = splitParens(culpritCell);
      const loc = locationOf(name);
      const id = loc ?? maps.characters.get(norm(name));
      if (!id) err(`Incident ${n}: unknown culprit "${name}"`);
      else {
        entry.culprit = id;
        if (!loc && !(id in cast)) warn(`Incident ${n}: culprit ${name} is not in the cast`);
      }
    } else warn(`Incident ${n}: no culprit`);
    incidents.push(entry);
  }
  script.incidents = incidents;

  if (row.story) script.story = row.story;
  if (row.mastermindHints) script.mastermindHints = row.mastermindHints;
  if (row.description) script.description = row.description;
  if (row.translator) script.translator = row.translator;
  if (row.specialRules) script.specialRules = row.specialRules.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  return { ok: !issues.some((i) => i.level === 'error'), script, issues };
}

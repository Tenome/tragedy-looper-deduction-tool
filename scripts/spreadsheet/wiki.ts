// Turns a script extracted from the fan wiki (see README.md for the json format) into spreadsheet cells.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { lookups, maps, norm } from './lib';

type Dictionary = Record<'characters' | 'roles' | 'plots' | 'incidents' | 'tragedys', Record<string, string>>;
const dictionary: Dictionary = JSON.parse(
  fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'zhNames.json'), 'utf-8')
);

export type WikiScript = {
  serial: string;
  title?: string; // English title if known, otherwise a translation is suggested later
  titleNative: string; // the title as written on the wiki / Japanese repo
  creator?: string;
  tragedySet: string;
  box?: string;
  loops?: number; // same number of loops for every difficulty
  loopsHard?: number; // fewest loops (hard) ...
  loopsEasy?: number; // ... to most loops (easy)
  difficulty?: string; // wiki difficulty, one number per loop count (same order: most loops first), e.g. "3 4"
  days: number;
  // everything below may be missing when the wiki only has the public information of a script
  mainPlot?: string;
  subPlots?: string[];
  cast?: { character: string; role: string; enters?: { loop?: number; day?: number }; turf?: string; paranoiaLimit?: number }[];
  incidents?: { day: number; incident: string; culprit?: string; fakeAs?: string }[];
  specialRules?: string;
  notes?: string;
  source?: string;
  /** Texts from the script page, translated to English like the rule text on the site. */
  story?: string; // 故事 / background story
  mastermindHints?: string; // 剧作家指南
  description?: string; // 剧本特征 / the author's remarks
  translator?: string;
};

export function importWikiScript(input: WikiScript) {
  const unknown = new Set<string>();
  const warnings: string[] = [];
  const tr = (kind: keyof Dictionary, term: string): string => {
    const english = {
      characters: maps.characters,
      roles: maps.roles,
      plots: maps.plots,
      incidents: maps.incidents,
      tragedys: maps.tragedys,
    }[kind].get(norm(term));
    if (english) {
      const l = (lookups as any)[kind][english];
      return l?.name ?? term;
    }
    const mapped = dictionary[kind][term.trim()];
    if (mapped) return mapped;
    unknown.add(term);
    return term;
  };

  const cells: Record<string, string> = {
    scriptSerial: input.serial,
    title: input.title ?? '',
    'TitleJP-CN': input.titleNative,
    TitleNative: input.titleNative,
    tragedySet: tr('tragedys', input.tragedySet),
    creator: input.creator ?? '',
    box: input.box ?? '',
    boxAlt: 'Fan',
    loopsHard: input.loopsHard ? String(input.loopsHard) : '',
    loopsEasy: String(input.loopsEasy ?? input.loops ?? ''),
    loopsRange:
      input.loopsHard && input.loopsEasy && input.loopsHard !== input.loopsEasy
        ? `${input.loopsHard} – ${input.loopsEasy}`
        : String(input.loopsEasy ?? input.loops ?? ''),
    daysPerLoop: String(input.days),
    mainPlot: input.mainPlot ? tr('plots', input.mainPlot) : '',
    specialRules: input.specialRules ?? '',
    notes: input.notes ?? '',
    SourceURL: input.source ?? '',
    difficulty: input.difficulty ?? '',
    story: input.story ?? '',
    mastermindHints: input.mastermindHints ?? '',
    description: input.description ?? '',
    translator: input.translator ?? '',
  };
  (input.subPlots ?? []).forEach((p, i) => (cells[`SubPlot ${i + 1}`] = tr('plots', p)));
  const cast = input.cast ?? [];
  cast.forEach((c, i) => {
    const n = i + 1;
    let id = tr('characters', c.character);
    if (c.enters?.loop !== undefined) id += ` (∞ ${c.enters.loop})`;
    if (c.enters?.day !== undefined) id += ` (Day ${c.enters.day})`;
    if (c.turf) id += ` (Turf: ${c.turf})`;
    if (c.paranoiaLimit !== undefined) id += ` (Paranoia Limit: ${c.paranoiaLimit})`;
    cells[`Cast ${n} ID`] = id;
    // role alternatives ("Key Person/Brain") are kept, each part is translated
    cells[`Cast ${n} Role`] = c.role.split(/\s*[\/|]\s*/).map((x) => tr('roles', x)).join('/');
  });
  if (cast.length > 12) warnings.push('more than 12 characters: added Cast 13+ columns');
  const incidents = input.incidents ?? [];
  incidents.forEach((inc, i) => {
    const n = i + 1;
    cells[`Day ${n}`] = String(inc.day);
    let real = tr('incidents', inc.incident);
    let fake = inc.fakeAs ? tr('incidents', inc.fakeAs) : undefined;
    // Normalise: the tuple is always [Fake Incident, <what Protagonists see>]; Faked Suicide stands alone
    if (fake === 'Fake Incident' || real === 'Fake Incident') {
      const shown = fake === 'Fake Incident' ? real : fake;
      real = shown ?? real;
      fake = 'Fake Incident';
    } else if (real === 'Faked Suicide' || fake === 'Faked Suicide') {
      real = 'Faked Suicide';
      fake = undefined;
    }
    cells[`Incident ${n}`] = fake && fake !== real ? `['${fake}', '${real}']` : real;
    if (inc.culprit) cells[`Culprit ${n} ID`] = ['Hospital', 'Shrine', 'City', 'School'].includes(inc.culprit) ? inc.culprit : tr('characters', inc.culprit);
  });
  if (incidents.length > 10) warnings.push('the sheet only has 10 incident columns');
  return { cells, unknown: [...unknown], warnings };
}

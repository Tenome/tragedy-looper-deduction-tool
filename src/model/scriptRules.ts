import {
  charactersLookup,
  incidentsLookup,
  plotsLookup,
  rolesLookup,
  tragedysLookup,
} from '../data';

/**
 * Game rule checks for a script. The JSON schema only checks the *shape* of a script; these checks
 * look at the rules of the game (plot role counts, incidents, culprits, ...).
 *
 * 'error'   = the script cannot be played as written.
 * 'warning' = suspicious, but there may be a legitimate reason (house rules, special rules, ...).
 */
export type RuleIssue = {
  severity: 'error' | 'warning';
  rule: string;
  message: string;
};

type Amount = number | readonly [number, number];

const asRange = (amount: Amount): [number, number] =>
  typeof amount === 'number' ? [amount, amount] : [amount[0], amount[1]];

const asList = <T>(value: T | readonly T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? [...(value as T[])] : [value as T];

type PlotEntry = string | readonly [string, Record<string, unknown>?];

const plotId = (entry: PlotEntry) => (typeof entry === 'string' ? entry : entry[0]);
/** The plot itself plus plots it pulls in ("Extra Plot"). */
const plotWithExtras = (entry: PlotEntry): string[] => {
  if (typeof entry === 'string') return [entry];
  const extra = entry[1]?.['Extra Plot'];
  return [entry[0], ...(typeof extra === 'string' ? [extra] : [])];
};

// Loosely typed view of a script, so this also works for user made scripts.
type LooseScript = {
  title?: string;
  tragedySet?: string;
  // A plot is its id, or [id, { 'Extra Plot': otherPlotId }] for plots that pull in another plot.
  mainPlot?: PlotEntry | readonly PlotEntry[];
  subPlots?: readonly PlotEntry[];
  daysPerLoop?: number;
  specialRules?: readonly string[];
  cast?: Record<string, string | readonly [string, ...unknown[]]>;
  incidents?: readonly {
    day: number;
    incident: string | readonly string[];
    culprit?: string;
    notTragedySpecified?: boolean;
  }[];
};

const locations = ['Hospital', 'Shrine', 'City', 'School'];

export function checkScriptRules(script: LooseScript): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const add = (severity: RuleIssue['severity'], rule: string, message: string) =>
    issues.push({ severity, rule, message });

  const tragedy = script.tragedySet
    ? (tragedysLookup as Record<string, (typeof tragedysLookup)[keyof typeof tragedysLookup]>)[
        script.tragedySet
      ]
    : undefined;
  if (!tragedy) {
    add('error', 'tragedy-set', `Unknown tragedy set "${script.tragedySet}".`);
    return issues;
  }

  // ---- plots -------------------------------------------------------------------------------
  // a single [id, options] pair must not be mistaken for a list of two plots
  const raw: unknown = script.mainPlot;
  const mainEntries: PlotEntry[] = !Array.isArray(raw)
    ? raw === undefined
      ? []
      : [raw as PlotEntry]
    : typeof raw[0] === 'string' && typeof raw[1] === 'object' && !Array.isArray(raw[1])
      ? [raw as unknown as PlotEntry]
      : (raw as PlotEntry[]);
  const subEntries: PlotEntry[] = [...(script.subPlots ?? [])];
  const mainPlots = mainEntries.map(plotId);
  const subPlots = subEntries.map(plotId);
  const expectedMain = (tragedy as { numberOfMainPlots?: number }).numberOfMainPlots ?? 1;
  const expectedSub = (tragedy as { numberOfSubPlots?: number }).numberOfSubPlots ?? 2;

  if (mainPlots.length !== expectedMain) {
    add(
      'error',
      'plot-count',
      `${tragedy.name} uses ${expectedMain} main plot(s), the script has ${mainPlots.length}.`
    );
  }
  if (subPlots.length !== expectedSub) {
    add(
      'error',
      'plot-count',
      `${tragedy.name} uses ${expectedSub} subplot(s), the script has ${subPlots.length}.`
    );
  }
  const allMain: readonly string[] = tragedy.mainPlots;
  const allSub: readonly string[] = tragedy.subPlots;
  for (const p of mainPlots) {
    if (!allMain.includes(p)) add('error', 'plot-set', `Main plot "${p}" is not part of ${tragedy.name}.`);
  }
  for (const p of subPlots) {
    if (!allSub.includes(p)) add('error', 'plot-set', `Subplot "${p}" is not part of ${tragedy.name}.`);
  }
  if (new Set([...mainPlots, ...subPlots]).size !== mainPlots.length + subPlots.length) {
    add('error', 'plot-duplicate', 'A plot is used more than once.');
  }

  // ---- roles ---------------------------------------------------------------------------------
  const cast = script.cast ?? {};
  const roleOf = (v: string | readonly [string, ...unknown[]]) => (typeof v === 'string' ? v : v[0]);
  const allCastRoles = Object.entries(cast).map(([character, v]) => ({ character, role: roleOf(v) }));
  // Rulebook: the Mystery Boy "always has a role not associated with the current plot", so he is not
  // part of the plot role counts.
  const mysteryBoy = allCastRoles.find((c) => c.character === 'mysteryBoy');
  // The Copycat is given an extra copy of another character's role, ignoring the role limits of the
  // tragedy set, so he does not count for the plot role counts either.
  const castRoles = allCastRoles.filter((c) => c.character !== 'mysteryBoy' && c.character !== 'copycat');

  for (const { character, role } of allCastRoles) {
    if (!(character in charactersLookup)) {
      add('error', 'cast-character', `Unknown character "${character}".`);
    }
    if (!role.split('|').every((r) => r in rolesLookup)) {
      add('error', 'cast-role', `${character} has unknown role "${role}".`);
    }
  }

  // Characters that enter on a loop / day set by the script. Without a value a special rule has to say when.
  for (const [character, v] of Object.entries(cast)) {
    const specified: { name: string }[] = (charactersLookup as Record<string, any>)[character]?.scriptSpecified ?? [];
    const given = typeof v === 'string' ? {} : ((v as readonly unknown[])[1] as Record<string, unknown> | undefined) ?? {};
    for (const spec of specified) {
      if (spec.name === 'Turf' || spec.name in given) continue;
      if ((script.specialRules?.length ?? 0) === 0) {
        add('warning', 'cast-parameter', `${character} needs "${spec.name}" (or a special rule that says when).`);
      }
    }
  }

  // Requirements of the plots. A key like "a|b" means: a or b may fill the slot.
  type Requirement = { alternatives: string[]; min: number; max: number };
  const requirements = new Map<string, Requirement>();
  for (const id of [...mainEntries, ...subEntries].flatMap(plotWithExtras)) {
    const plot = (plotsLookup as Record<string, { roles?: Record<string, Amount> }>)[id];
    for (const [key, amount] of Object.entries(plot?.roles ?? {})) {
      const [min, max] = asRange(amount);
      const existing = requirements.get(key);
      requirements.set(key, {
        alternatives: key.split('|'),
        // Plots that need the same role share it: the character fulfilling it counts for both plots.
        // So the minimum is the highest minimum of a single plot, the maximum the sum.
        min: Math.max(existing?.min ?? 0, min),
        max: (existing?.max ?? 0) + max,
      });
    }
  }

  // Which requirement slots a cast member can fill. A plain role fills the slot of that role (or an
  // "a|b" slot that lists it). A dual role of the cast ("a|b") fills its own slot and the plain slot
  // of either role, because the character has that role in one of the worlds. A plain "person" may
  // fill a slot like person|serialKiller, but there can be any number of them, so they need not.
  const slotsOf = (role: string): string[] =>
    [...requirements.entries()]
      .filter(([key, req]) => {
        if (key === role) return true;
        if (role.includes('|')) return !key.includes('|') && role.split('|').includes(key);
        return req.alternatives.includes(role);
      })
      .map(([key]) => key);
  const members = castRoles
    .map((c) => ({ slots: slotsOf(c.role), optional: c.role === 'person' }))
    .filter((m) => m.slots.length > 0);
  const slotKeys = [...requirements.keys()];
  // Every member that can fill a slot has to fill one (otherwise the plots get too many of that
  // role), and every slot needs its minimum.
  const feasible = (() => {
    const used = new Map<string, number>(slotKeys.map((k) => [k, 0]));
    const assign = (i: number): boolean => {
      if (i === members.length) {
        return slotKeys.every((k) => used.get(k)! >= requirements.get(k)!.min);
      }
      if (members[i].optional && assign(i + 1)) return true;
      for (const slot of members[i].slots) {
        if (used.get(slot)! >= requirements.get(slot)!.max) continue;
        used.set(slot, used.get(slot)! + 1);
        const ok = assign(i + 1);
        used.set(slot, used.get(slot)! - 1);
        if (ok) return true;
      }
      return false;
    };
    return assign(0);
  })();
  const count = (key: string) => castRoles.filter((c) => slotsOf(c.role).includes(key)).length;
  const required = new Set<string>();
  for (const req of requirements.values()) {
    req.alternatives.forEach((a) => required.add(a));
  }
  if (!feasible) {
    let reported = false;
    for (const [key, req] of requirements) {
      const n = count(key);
      if (n >= req.min && n <= req.max) continue;
      reported = true;
      add(
        'error',
        'role-count',
        `Plots require ${req.min === req.max ? req.min : `${req.min}-${req.max}`}x ${key}, the cast has ${n}.`
      );
    }
    if (!reported) {
      add('error', 'role-count', 'The roles of the cast do not fit what the plots require.');
    }
  }

  if (mysteryBoy && required.has(mysteryBoy.role)) {
    add(
      'error',
      'mystery-boy-role',
      `The Mystery Boy always has a role that is not associated with the current plots, but "${mysteryBoy.role}" is used by them.`
    );
  }

  const additional = new Set<string>(
    ((tragedy as { aditionalRoles?: readonly string[] }).aditionalRoles ?? []).flatMap((r) =>
      r.split('|')
    )
  );
  for (const { character, role } of castRoles) {
    if (role === 'person' || !role.split('|').every((r) => r in rolesLookup)) continue;
    if (!role.split('|').some((r) => required.has(r) || additional.has(r)) && !required.has(role)) {
      add(
        'warning',
        'role-unused',
        `${character} is "${role}", but none of the chosen plots (or ${tragedy.name}) uses that role.`
      );
    }
  }
  for (const role of new Set(allCastRoles.map((c) => c.role))) {
    const max = (rolesLookup as Record<string, { max?: number }>)[role]?.max;
    const used = castRoles.filter((c) => c.role === role).length;
    if (max !== undefined && used > max) {
      add('error', 'role-max', `Role "${role}" can be used at most ${max}x, the cast has ${used}.`);
    }
  }

  // ---- incidents -----------------------------------------------------------------------------
  const days = script.daysPerLoop;
  const usedDays = new Map<number, number>();
  const culprits = new Map<string, number>();
  const allowed: readonly string[] = tragedy.incidents;

  for (const entry of script.incidents ?? []) {
    // a faked incident is written as [faked, real]; the real one is the last entry
    const names = asList(entry.incident);
    const real = names[names.length - 1];
    const meta = (incidentsLookup as Record<string, { repeatedCulprit?: boolean; name: string }>)[real];

    if (!meta) {
      add('error', 'incident-unknown', `Unknown incident "${real}".`);
      continue;
    }
    if (!entry.notTragedySpecified && !allowed.includes(real)) {
      add('error', 'incident-set', `Incident "${real}" is not part of ${tragedy.name}.`);
    }
    if (days !== undefined && (entry.day < 1 || entry.day > days)) {
      add('error', 'incident-day', `Incident "${real}" is on day ${entry.day}, but there are ${days} days per loop.`);
    }
    usedDays.set(entry.day, (usedDays.get(entry.day) ?? 0) + 1);

    if (entry.culprit !== undefined) {
      // some incidents (e.g. in Cosmic Evil) have a location as their culprit
      if (!(entry.culprit in cast) && !locations.includes(entry.culprit)) {
        add('error', 'culprit-cast', `Culprit "${entry.culprit}" of "${real}" is not in the cast.`);
      }
      if (!meta.repeatedCulprit) culprits.set(entry.culprit, (culprits.get(entry.culprit) ?? 0) + 1);
    }
  }
  for (const [day, n] of usedDays) {
    if (n > 1) add('warning', 'incident-day-duplicate', `${n} incidents are scheduled on day ${day}.`);
  }
  for (const [culprit, n] of culprits) {
    if (n > 1) {
      add('error', 'culprit-repeat', `${culprit} is the culprit of ${n} incidents (only allowed for incidents that say so).`);
    }
  }

  return issues;
}

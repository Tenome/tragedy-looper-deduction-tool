// Runs the game rule checks (src/model/scriptRules.ts) over every built-in script.
//
//   npx tsx scripts/checkScriptRules.ts                    report everything, fail on NEW errors
//   npx tsx scripts/checkScriptRules.ts --update-baseline  accept the current errors as known
//
// Known problems are kept in scripts/scriptRulesBaseline.json so the check can be enforced for new
// and changed scripts without first fixing every existing one (some are special rules or rules the
// checker does not model yet). Fix a script and re-run with --update-baseline to shrink the list.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as data from '../src/data';
import { checkScriptRules } from '../src/model/scriptRules';

const baselinePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'scriptRulesBaseline.json');

const keyOf = (script: any, issue: { rule: string; message: string }) =>
    `${script.title} | ${script.creator ?? ''} | ${issue.rule} | ${issue.message}`;

export function checkAllScripts({ updateBaseline = false, quiet = false } = {}): number {
    const scripts = Object.values((data as any).scriptsLookup ?? (data as any).scripts ?? {}) as any[];
    const baseline = new Set<string>(
        fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf-8')) : []
    );
    const current: string[] = [];
    let newErrors = 0;
    let known = 0;
    let warnings = 0;

    for (const script of scripts) {
        for (const issue of checkScriptRules(script)) {
            const key = keyOf(script, issue);
            const isError = issue.severity === 'error';
            if (isError) current.push(key);
            const accepted = isError && baseline.has(key);
            if (isError && accepted) known++;
            else if (isError) newErrors++;
            else warnings++;
            if (!quiet && !accepted) {
                const set = script.set?.[0] ? `${script.set[0].name} ${script.set[0].number ?? ''}`.trim() : script.creator;
                const out = isError ? console.error : console.log;
                out(`${isError ? '❌' : '⚠️ '} [${issue.rule}] "${script.title}" (${set}): ${issue.message}`);
            }
        }
    }

    if (updateBaseline) {
        fs.writeFileSync(baselinePath, JSON.stringify([...new Set(current)].sort(), undefined, 2) + '\n');
        console.log(`Baseline updated: ${new Set(current).size} known errors.`);
        return 0;
    }
    const stale = [...baseline].filter((k) => !current.includes(k)).length;
    console.log(
        `${scripts.length} scripts checked: ${newErrors} new errors, ${known} known errors, ${warnings} warnings` +
            (stale > 0 ? ` (${stale} baseline entries are fixed, run with --update-baseline)` : '')
    );
    return newErrors;
}

if (process.argv[1]?.includes('checkScriptRules')) {
    process.exit(checkAllScripts({ updateBaseline: process.argv.includes('--update-baseline') }) > 0 ? 1 : 0);
}

// Workflow for the "Tragedy Looper Scripts Spreadsheet" (see scripts/spreadsheet/README.md).
//
//   npx tsx scripts/spreadsheet.ts <command> [options]
//
//   names                        which spreadsheet rows can be turned into a site script, and why not
//   generate <serial...>         print the site script of a row, validated against schema and game rules
//        --append <scripts.jsonc>   add the generated scripts to that data file
//   match                        match site scripts to rows (English title, JP/CN title, set number)
//        --apply                    write catalogNumber into the data files
//   untranslated                 rows that only have a JP/CN title (candidates for translation)
//   import-wiki <files|folder>   add scripts extracted from the fan wiki to the sheet (see README)
//        --dry-run                  only check them (schema + game rules), write nothing
//   show <serial>                print the non-empty cells of a row
//
// Common option: --csv <file>  (default: the working copy next to the original spreadsheet)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser';
import { checkScriptRules } from '../src/model/scriptRules';
import { validateScript } from './validation';
import {
  norm,
  readSheet,
  rowOf,
  rowToScript,
  normalizeSerial,
  writeSheet,
  setCells,
  type Row,
  type Sheet,
} from './spreadsheet/lib';
import { importWikiScript } from './spreadsheet/wiki';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultCsv = path.resolve(
  root,
  '../tragedy-looper-deduction-tool/static/cards/script cards/Tragedy Looper Scripts Spreadsheet (working).csv'
);

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const csvPath = option('--csv') ?? defaultCsv;
const positional = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1]?.startsWith('--') && !['--apply'].includes(args[i - 1])));
const command = positional[0];

const isFilled = (row: Row) => Object.entries(row).some(([k, v]) => k !== 'scriptSerial' && v !== '');

function loadRows(sheet: Sheet) {
  return sheet.rows.map((r) => rowOf(sheet, r));
}

// ---------------------------------------------------------------------------------------------
function cmdNames() {
  const sheet = readSheet(csvPath);
  const rows = loadRows(sheet);
  let ok = 0;
  let manual = 0;
  let empty = 0;
  const reasons = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.scriptSerial || !row.mainPlot) {
      empty++;
      continue;
    }
    const g = rowToScript(row);
    if (g.ok) ok++;
    else {
      manual++;
      for (const i of g.issues.filter((i) => i.level === 'error')) {
        const key = i.message.replace(/^(Cast|Incident) \d+: /, '');
        reasons.set(key, [...(reasons.get(key) ?? []), row.scriptSerial]);
      }
    }
  }
  console.log(`${ok} rows convert cleanly, ${manual} need a human, ${empty} are placeholders (no plots).`);
  const sorted = [...reasons].sort((a, b) => b[1].length - a[1].length);
  for (const [reason, serials] of sorted.slice(0, 60)) {
    console.log(`  ${String(serials.length).padStart(3)}x ${reason}  [${serials.slice(0, 4).join(', ')}${serials.length > 4 ? ', …' : ''}]`);
  }
  if (sorted.length > 60) console.log(`  … ${sorted.length - 60} more kinds of problems`);
}

// ---------------------------------------------------------------------------------------------
function indentOf(text: string) {
  const m = text.match(/\n( +|\t+)"/);
  return m ? (m[1][0] === '\t' ? { insertSpaces: false, tabSize: 1 } : { insertSpaces: true, tabSize: m[1].length }) : { insertSpaces: true, tabSize: 2 };
}

function cmdGenerate() {
  const serials = positional.slice(1).map(normalizeSerial);
  if (serials.length === 0) throw new Error('generate needs at least one serial, e.g. MC-F-056');
  const sheet = readSheet(csvPath);
  const rows = loadRows(sheet);
  const generated: any[] = [];
  let failed = false;
  for (const serial of serials) {
    const row = rows.find((r) => normalizeSerial(r.scriptSerial) === serial);
    if (!row) {
      console.error(`❌ ${serial}: not in the spreadsheet`);
      failed = true;
      continue;
    }
    const g = rowToScript(row);
    for (const i of g.issues) console.log(`${i.level === 'error' ? '❌' : '⚠️ '} ${serial}: ${i.message}`);
    if (!g.ok) {
      failed = true;
      continue;
    }
    const validation = validateScript(g.script);
    if (!validation.valid) {
      failed = true;
      console.error(`❌ ${serial}: schema validation failed`);
      for (const e of validation.errors.slice(0, 8)) console.error(`     ${e.path} ${e.message}`);
      continue;
    }
    let ruleError = false;
    for (const issue of checkScriptRules(g.script)) {
      console.log(`${issue.severity === 'error' ? '❌' : '⚠️ '} ${serial}: [${issue.rule}] ${issue.message}`);
      if (issue.severity === 'error') ruleError = true;
    }
    if (ruleError) {
      failed = true;
      if (!flag('--allow-rule-errors')) continue; // stays in the sheet only
    }
    generated.push(g.script);
  }
  const target = option('--append');
  if (target && generated.length > 0) {
    if (failed) console.log('Some rows were not added (see above); the others are.');
    let text = fs.readFileSync(target, 'utf-8');
    const doc = parse(text) as { scripts: any[] };
    const known = new Set(doc.scripts.map((s) => s.catalogNumber).filter(Boolean));
    for (const script of generated) {
      if (known.has(script.catalogNumber)) {
        console.log(`skip ${script.catalogNumber}: already in ${path.basename(path.dirname(target))}`);
        continue;
      }
      text = applyEdits(text, modify(text, ['scripts', -1], script, { formattingOptions: { ...indentOf(text), eol: '\n' } }));
      console.log(`added ${script.catalogNumber} "${script.title}" to ${target}`);
    }
    fs.writeFileSync(target, text, 'utf-8');
  } else {
    console.log(JSON.stringify(generated.length === 1 ? generated[0] : generated, undefined, 2));
  }
  if (failed) process.exitCode = 1;
}

// ---------------------------------------------------------------------------------------------
type SiteScript = { file: string; index: number; title: string; creator?: string; tragedySet?: string; catalogNumber?: string; set: { name: string; number?: number }[] };

function loadSiteScripts(): SiteScript[] {
  const out: SiteScript[] = [];
  for (const dir of fs.readdirSync(path.join(root, 'data'))) {
    const file = path.join(root, 'data', dir, 'scripts.jsonc');
    if (!fs.existsSync(file)) continue;
    const errors: ParseError[] = [];
    const doc = parse(fs.readFileSync(file, 'utf-8'), errors) as { scripts?: any[] };
    (doc.scripts ?? []).forEach((s, index) =>
      out.push({ file, index, title: s.title, creator: s.creator, tragedySet: s.tragedySet, catalogNumber: s.catalogNumber, set: s.set ?? [] })
    );
  }
  return out;
}

function cmdMatch() {
  const sheet = readSheet(csvPath);
  const rows = loadRows(sheet).filter((r) => r.scriptSerial);
  const site = loadSiteScripts();
  const byTitle = new Map<string, Row[]>();
  const byNative = new Map<string, Row[]>();
  const bySet = new Map<string, Row[]>();
  const add = (m: Map<string, Row[]>, k: string, r: Row) => k && m.set(k, [...(m.get(k) ?? []), r]);
  for (const r of rows) {
    add(byTitle, norm(r.title), r);
    add(byNative, norm(r['TitleJP-CN'] ?? ''), r);
    if (r.box && r.setNumber) add(bySet, `${norm(r.box)}#${Number(r.setNumber)}`, r);
  }

  type Result = { s: SiteScript; row?: Row; how?: string; note?: string };
  const results: Result[] = [];
  for (const s of site) {
    const pick = (candidates: Row[] | undefined) => {
      if (!candidates?.length) return undefined;
      // prefer the same tragedy set (spreadsheet shows names, site shows ids)
      const sameSet = candidates.filter((c) => s.tragedySet && norm(c.tragedySet) === norm(s.tragedySet));
      const pool = sameSet.length > 0 ? sameSet : candidates;
      const sameCreator = pool.filter((c) => s.creator && norm(c.creator) === norm(s.creator));
      return sameCreator.length > 0 ? sameCreator : pool;
    };
    const setKeys = s.set.map((x) => `${norm(x.name)}#${x.number}`);
    const viaSet = pick(setKeys.flatMap((k) => bySet.get(k) ?? []));
    const viaTitle = pick(byTitle.get(norm(s.title)));
    const viaNative = pick(byNative.get(norm(s.title)));
    const attempts: [string, Row[] | undefined][] = [['English title', viaTitle], ['JP/CN title', viaNative], ['set number', viaSet]];
    const hit = attempts.find(([, c]) => c && c.length > 0);
    if (!hit) {
      results.push({ s });
      continue;
    }
    const [how, candidates] = hit as [string, Row[]];
    if (candidates.length > 1) {
      results.push({ s, how, note: `ambiguous: ${candidates.map((c) => c.scriptSerial).join(', ')}` });
      continue;
    }
    const row = candidates[0];
    let note: string | undefined;
    if (how !== 'set number' && viaSet?.length === 1 && viaSet[0] !== row) {
      note = `title says ${row.scriptSerial} but set number says ${viaSet[0].scriptSerial}`;
    }
    if (!note && s.creator && row.creator && norm(s.creator) !== norm(row.creator) && !(viaSet?.length === 1 && viaSet[0] === row)) {
      note = `creator differs: site "${s.creator}", sheet "${row.creator}"`;
    }
    results.push({ s, row, how, note });
  }

  // a serial must not be claimed twice
  const claimed = new Map<string, Result[]>();
  for (const r of results) if (r.row && !r.note) claimed.set(r.row.scriptSerial, [...(claimed.get(r.row.scriptSerial) ?? []), r]);
  for (const [serial, rs] of claimed) {
    if (rs.length > 1) rs.forEach((r) => (r.note = `${serial} claimed by ${rs.length} site scripts`));
  }

  const good = results.filter((r) => r.row && !r.note);
  const bad = results.filter((r) => r.row && r.note);
  const ambiguous = results.filter((r) => !r.row && r.note);
  const none = results.filter((r) => !r.row && !r.note);
  const already = good.filter((r) => r.s.catalogNumber);
  const matched = new Set(results.filter((r) => r.row).map((r) => r.row!.scriptSerial));

  const label = (r: Result) => `${path.basename(path.dirname(r.s.file))}[${r.s.index}] "${r.s.title}"`;
  const byHow: Record<string, number> = {};
  good.forEach((r) => (byHow[r.how!] = (byHow[r.how!] ?? 0) + 1));
  console.log(`${site.length} site scripts: ${good.length} matched cleanly ${JSON.stringify(byHow)}, ${already.length} already numbered, ${bad.length + ambiguous.length} need review, ${none.length} not in the sheet.`);
  for (const r of [...bad, ...ambiguous]) console.log(`⚠️  ${label(r)} → ${r.row?.scriptSerial ?? ''} ${r.note}`);
  for (const r of none) console.log(`·  not in sheet: ${label(r)} by ${r.s.creator ?? '?'}`);
  const unmatchedRows = rows.filter((r) => isFilled(r) && !matched.has(r.scriptSerial));
  console.log(`${unmatchedRows.length} filled spreadsheet rows have no site script yet.`);
  if (flag('--verbose')) for (const r of good) console.log(`✓ ${r.row!.scriptSerial} ← ${label(r)} (${r.how})`);

  if (flag('--apply')) {
    const byFile = new Map<string, Result[]>();
    for (const r of good) if (r.s.catalogNumber !== normalizeSerial(r.row!.scriptSerial)) byFile.set(r.s.file, [...(byFile.get(r.s.file) ?? []), r]);
    let n = 0;
    for (const [file, rs] of byFile) {
      let text = fs.readFileSync(file, 'utf-8');
      const formattingOptions = { ...indentOf(text), eol: '\n' };
      for (const r of rs) {
        text = applyEdits(
          text,
          modify(text, ['scripts', r.s.index, 'catalogNumber'], normalizeSerial(r.row!.scriptSerial), {
            formattingOptions,
            // right after the title, like the other header fields
            getInsertionIndex: (props) => props.indexOf('title') + 1,
          })
        );
        n++;
      }
      fs.writeFileSync(file, text, 'utf-8');
    }
    console.log(`Wrote ${n} catalog numbers into ${byFile.size} data files.`);
  }
}

// ---------------------------------------------------------------------------------------------
function cmdUntranslated() {
  const sheet = readSheet(csvPath);
  const rows = loadRows(sheet);
  const latin = /[A-Za-z]/;
  const todo = rows.filter((r) => r.scriptSerial && r['TitleJP-CN'] && (!r.title || !latin.test(r.title)));
  console.log(`${todo.length} rows have a JP/CN title but no English title.`);
  for (const r of todo) console.log(`${r.scriptSerial}\t${r['TitleJP-CN']}\t${r.creator}\t${r.tragedySet}`);
}

function cmdImportWiki() {
  const dryRun = flag('--dry-run');
  const inputs = positional.slice(1).flatMap((f) =>
    fs.existsSync(f) && fs.statSync(f).isDirectory()
      ? fs.readdirSync(f).filter((x) => x.endsWith('.json')).sort().map((x) => path.join(f, x))
      : [f]
  );
  if (inputs.length === 0) throw new Error('import-wiki needs json files or a folder (see scripts/spreadsheet/README.md)');
  const sheet = readSheet(csvPath);
  let failed = 0;
  for (const file of inputs) {
    const input = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const result = importWikiScript(input);
    const serial = normalizeSerial(result.cells.scriptSerial);
    console.log(`--- ${serial} ${result.cells.title} (${path.basename(file)})`);
    for (const w of result.warnings) console.log(`⚠️  ${w}`);
    if (result.unknown.length > 0) console.log(`❓ unknown terms: ${result.unknown.join(', ')}`);
    let r = sheet.rows.find((x) => normalizeSerial(x[sheet.header.indexOf('scriptSerial')]) === serial);
    const existing = r && Object.entries(rowOf(sheet, r)).some(([k, v]) => v && k !== 'scriptSerial' && k !== 'title' && k !== 'TitleJP-CN' && k !== 'creator' && k !== 'tragedySet' && k !== 'boxAlt' && k !== 'box');
    if (existing && !flag('--overwrite')) {
      console.log(`❌ ${serial} already has script data in the sheet; use --overwrite to replace it`);
      failed++;
      continue;
    }
    // the sheet's numbering sometimes differs from the wiki's: never replace a row that is about another script
    const knownNative = r ? rowOf(sheet, r)['TitleJP-CN'] : '';
    const knownTitle = r ? rowOf(sheet, r).title : '';
    // (the sheet keeps the Japanese title where the wiki shows its Chinese translation, so only English + native together count)
    if (knownTitle && result.cells.title && norm(knownTitle) !== norm(result.cells.title) && knownNative && result.cells['TitleJP-CN'] && norm(knownNative) !== norm(result.cells['TitleJP-CN'])) {
      console.log(`⚠️  CONFLICT: the sheet row ${serial} is "${knownNative}", the import is "${result.cells['TitleJP-CN']}"`);
      if (!flag('--force-conflict')) {
        if (!dryRun) {
          failed++;
          continue;
        }
      }
    }
    const draft = r ? [...r] : sheet.header.map(() => '');
    // keep what the sheet already knows (box, set number, ...) when the import has nothing for the cell
    const cells = Object.fromEntries(Object.entries(result.cells).filter(([k, v]) => v !== '' || !draft[sheet.header.indexOf(k)]));
    const probe = { header: sheet.header, rows: [draft] } as Sheet;
    setCells(probe, draft, cells);
    for (const h of probe.header) if (!sheet.header.includes(h)) sheet.header.push(h);
    while (draft.length < sheet.header.length) draft.push('');
    const g = rowToScript(rowOf(sheet, draft));
    let bad = false;
    for (const i of g.issues) {
      console.log(`${i.level === 'error' ? '❌' : '⚠️ '} ${i.message}`);
      if (i.level === 'error') bad = true;
    }
    if (g.ok) {
      const v = validateScript(g.script);
      if (!v.valid) {
        bad = true;
        for (const e of v.errors.slice(0, 5)) console.log(`❌ schema: ${e.path} ${e.message}`);
      }
      for (const issue of checkScriptRules(g.script)) {
        console.log(`${issue.severity === 'error' ? '❌' : '⚠️ '} [${issue.rule}] ${issue.message}`);
        if (issue.severity === 'error') bad = true;
      }
    }
    if (bad) failed++;
    if (dryRun) continue;
    if (!r) sheet.rows.push(draft);
    else draft.forEach((v, i) => (r![i] = v));
    while (sheet.rows.some((x) => x.length < sheet.header.length)) sheet.rows.forEach((x) => { while (x.length < sheet.header.length) x.push(''); });
  }
  if (!dryRun) {
    writeSheet(csvPath, sheet);
    console.log(`Wrote ${inputs.length} scripts to ${csvPath}`);
  }
  console.log(`${inputs.length} files, ${failed} with problems${dryRun ? ' (dry run, nothing written)' : ''}`);
  if (failed) process.exitCode = 1;
}

// ---------------------------------------------------------------------------------------------
function cmdShow() {
  const sheet = readSheet(csvPath);
  for (const serial of positional.slice(1).map(normalizeSerial)) {
    const r = sheet.rows.find((x) => normalizeSerial(x[0]) === serial);
    console.log(r ? JSON.stringify(Object.fromEntries(Object.entries(rowOf(sheet, r)).filter(([, v]) => v))) : `${serial}: not in the sheet`);
  }
}

const commands: Record<string, () => void> = {
  show: cmdShow,
  names: cmdNames,
  generate: cmdGenerate,
  match: cmdMatch,
  untranslated: cmdUntranslated,
  'import-wiki': cmdImportWiki,
};
if (!command || !commands[command]) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf-8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
  process.exit(command ? 1 : 0);
}
commands[command]();

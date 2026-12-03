# Scripts spreadsheet workflow

The spreadsheet (`static/cards/script cards/Tragedy Looper Scripts Spreadsheet.csv`) is the master list of
all known scripts, official and fan made. `scripts/spreadsheet.ts` connects it to the site data.
Work on the "(working)" copy next to it; copy it back when you are happy.

```
npx tsx scripts/spreadsheet.ts names            # which rows convert to site scripts, and what blocks the others
npx tsx scripts/spreadsheet.ts generate MC-F-056            # print the site script of a row (validated)
npx tsx scripts/spreadsheet.ts generate MC-F-056 --append data/fandom-wiki/scripts.jsonc
npx tsx scripts/spreadsheet.ts match [--apply] [--verbose]  # catalog numbers for existing site scripts
npx tsx scripts/spreadsheet.ts untranslated     # rows with only a JP/CN title
npx tsx scripts/spreadsheet.ts import-wiki script.json      # add a fan wiki script to the sheet
```

After changing data run `npm run prepare`, `npm test` and `npm run check-scripts`.

## Cell conventions

* Plots, roles, characters, incidents are the English **display names** of the site; the tool maps them
  to ids (case, punctuation and curly quotes do not matter).
* Cast ID suffixes: `Godly Being (∞ 3)` = enters on loop 3, `Transfer Student (Day 2)` = enters on day 2,
  `Boss (Turf: Hospital)` or `Boss (Hospital)` = turf of the Boss.
* A plot with options is written like python: `['Twisted Truth', {'Extra Plot': 'Bloody Mass'}]`; a faked
  incident `['Faked Incident', 'Real Incident']`; role parameters `['Animus', {'world': 'normal'}]`.
* Culprits are characters or `Hospital` / `Shrine` / `City` / `School`.
* Serials: official `MC-002`, fan scripts get `-F-` (`MC-F-056`).
* Extra columns: `TitleNative` (title in the original language), `SourceURL`.
* Rows that need a human (role alternatives like `Key Person/Brain`, unknown names, ...) are listed by
  `names` and are never written to the site.

## What `match` does

For each script in `data/*/scripts.jsonc` it looks for a row by English title, then by JP/CN title, then by
the box + set number. It prefers rows with the same tragedy set and creator. It only writes
(`--apply`) clean matches. Anything ambiguous, claimed twice, or where title and set number disagree
(or the creator differs) is reported for review. Numbers go into the new `catalogNumber` field.

## Adding a fan script from the wiki

1. Open the script page of https://tragedyrooper.fandom.com/zh/wiki/民间剧本 (or the Japanese repo it links to,
   for example https://sangeki.boardgame.work/scenario/42) and read the public and private information.
2. Write it as json:

```json
{
  "serial": "MC-F-056", "titleNative": "静默天平", "title": "Silent Balance (optional, a guess is fine)",
  "creator": "影影子", "tragedySet": "午夜圆环", "loops": 4, "days": 5,
  "mainPlot": "…", "subPlots": ["…", "…"],
  "cast": [{ "character": "神灵", "role": "心理医生", "enters": { "loop": 3 } }],
  "incidents": [{ "day": 1, "incident": "预兆", "culprit": "神秘少年" }],
  "notes": "", "source": "https://…"
}
```

   Names may be English or Chinese; Chinese terms are translated with `zhNames.json`. Unknown terms are
   reported, add them to the dictionary. `enters` sets the loop (or `day`) a character appears on, `turf` the
   Boss's location, `fakeAs` on an incident marks a faked incident.
3. `import-wiki script.json` writes the row and immediately validates it against the schema and game rules.
4. `generate <serial> --append data/fandom-wiki/scripts.jsonc` puts it on the site.

## Checking against the original Chinese scripts

The maintainer keeps the original text files of the Chinese fan scripts (one folder per set, for example
`ahr`, `btx`, `mz`). When the sheet or wiki data of a script looks wrong or fails the rule checks, compare it
with that copy. In those files `A\B` in a role means outer world role \ inner world role, which is a dual role
on the site (`conspiracyTheorist|obstinate`).

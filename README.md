# Tragedy Looper Deduction Tool

A free web tool for [Tragedy Looper (惨劇 RoopeR)](https://boardgamegeek.com/boardgame/148319/tragedy-looper),
the scenario-based deduction game in which the Protagonists loop through the same days to prevent a tragedy.

- Live site: <https://tragedy-looper.github.io/>
- This fork: <https://tenome.github.io/tragedy-looper-deduction-tool/>
- Discussion and bug reports: the [BoardGameGeek thread](https://boardgamegeek.com/thread/3066363/website-generate-script-specific-mastermind-and-pl), or a GitHub issue.

## What it does

Pick a script and the site builds the sheets you need to play it:

- **Player aid** for the Protagonists: a deduction matrix for the characters in that script, with the
  plots, roles and incidents that can appear. Your marks are saved in the browser, so an accidental reload
  loses nothing.
- **Mastermind aid**: a checklist and script overview for the Mastermind.
- **Script cards**: printable character and script cards, with translated text where available.
- **Script library**: the official Z-Man and WizKids scripts plus a large collection of fan-made scripts
  (Fandom wiki, Sangeki, Tragedy Looper Scripts and others), searchable and filterable.
- **Wiki pages** for every character, role, incident, plot, tragedy set and keyword.
- **Languages**: English, German, Japanese, Traditional Chinese and Korean. Script titles, stories,
  Mastermind hints and special rules are included in their native language when the source has them.

## How to use it

### Play a published script

1. Open the **Script** page and choose a script. Use the search and filters to narrow the list.
2. Open the script's **overview** to check its cast, plots, incidents and difficulty. The overview also shows
   warnings if the script breaks a game rule.
3. Open the **Player aid** (Protagonists) or **Mastermind aid** (Mastermind) and print it or use it on screen.

On phones the player aid defaults to a touch layout. Add `?print` to the URL to force the print layout.

### Build your own script

Use the button to create a new script on the Script page. Choose the tragedy set, plots, cast, roles and
incidents. Your script is saved in your browser's local storage, so switching browsers or clearing site data
removes it. You can also write a script as text in JSON format (see [Adding content](#adding-content)).

### Custom script lists

You can group scripts into your own lists, for example "Scripts I think are good" or "Next game night".

1. On the Script page, use the list menu on a script to add it to a list, or to create a new list.
2. Open the **My Lists** tab to rename a list, reorder or remove its scripts, or delete the list.
3. Use the share link to copy a link to the list. Anyone who opens it sees your list and can use
   **Save to my lists** to keep a copy.

Lists live in your browser. A shared link carries the list name and its scripts, so there is no server
copy. To keep a list safe, keep its link.

### Dual roles (Another Horizon R)

Some Another Horizon R roles switch between two roles, such as Key Person and Brain. In texts they are written
with a bar: `:keyPerson|brain:`.

## Adding content

Everything is stored in JSON files, so contributing needs no code. Every data type has a JSON schema that
validates it and gives you autocomplete in an editor that supports JSON schema (for example VS Code).

**Prerequisites:** Node.js and npm.

```bash
npm ci                 # install dependencies, generate schemas and data (runs `prepare`)
npm run dev            # local dev server
npm run prepare        # regenerate schemas and data after changing data files
npm test               # validate data files, duplicate scripts and :keyword: tokens in texts
npm run check-scripts  # game rule checks for all scripts (also part of `npm test`)
npm run check          # svelte-check / TypeScript
```

After changing data files, run `npm run prepare` again. Otherwise the dev server shows stale data.

### Where the data lives

- `data/<set>/` holds one folder per tragedy set or collection (`base-game`, `another-horizon`, `sangeki`,
  `fandom-wiki`, ...). Each has files for characters, incidents, plots, roles, scripts and so on.
- Scripts depend on the other files of their set. If you add a new incident, role or plot, run
  `npm run prepare` and point the file at the dev schema before the editor recognises it.
- The GitHub web editor (press <kbd>.</kbd>) gives autocomplete too, but it can't see new roles or
  incidents because the schemas are not regenerated there.

### Text keywords

Texts can reference game concepts with `:id:`, for example `:paranoia:`, `:shrineMaiden:` or `:serialMurder:`.
They are shown as icons or as styled, linked names. `npm test` fails if an id does not exist.

The **IDs** page of the site converts plain text to tagged text: paste in a script text or JSON and copy the
result. It matches whole words, ignores case and ignores text that is already tagged. It is a helper, not a
perfect tool, so check the output. For example, "Little Sister" is always tagged as the keyword, even
where the text means the role.

### Rule checks

Scripts are checked against the game rules by `src/model/scriptRules.ts`: role counts per plot, incidents on
valid days, culprits in the cast, no character as culprit of two incidents, and more. Known problems of
existing scripts are listed in `scripts/scriptRulesBaseline.json`, and `npm test` only fails for new ones. To
shrink that list after fixing a script, run:

```bash
npx tsx scripts/checkScriptRules.ts --update-baseline
```

### Translations

Translations are in `translations/` (`de.json`, `ja.json`, `zh-TW.json`, `ko.json`). Each file maps the
English text to its translation. Chinese must be Traditional (`zh-TW`). Korean has a glossary in
`translations/ko.GLOSSARY.md`. The **Translations** page of the site lists missing translations.

### Script card images

The script card SVGs are in `static/cards/script cards/`. Compress them in place with
`Compress SVGs.bat` (needs [scour](https://pypi.org/project/scour/)). The `rulebooks/` folder is git-ignored.

### Importing fan scripts from the spreadsheet

`static/cards/script cards/Tragedy Looper Scripts Spreadsheet.csv` is the master list of all known scripts.
`scripts/spreadsheet.ts` converts rows into site scripts and imports scripts from the fan wiki. See
[`scripts/spreadsheet/README.md`](scripts/spreadsheet/README.md) for the commands and cell conventions.

## Contributing

1. Fork the repository and create a branch.
2. Make your change, then run `npm run prepare`, `npm test` and `npm run check-scripts`.
3. Open a pull request. CI runs the schema tests, and a merge into `master` deploys the site to GitHub Pages.

## Roadmap

- [x] Correct character metadata (start positions, forbidden locations)
- [x] Generated character and script cards
- [x] Persistent player aid choices
- [x] Custom script lists with share links
- [ ] Enforce more rules in validation, for example scripts with the wrong roles
- [ ] Better localization with placeholders, so repeated text is translated once

There is no fixed schedule. Issues and pull requests are welcome.

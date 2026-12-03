<script lang="ts" module>
  const icons = ['paranoia', 'goodwill', 'intrigue', 'hope', 'dispair'] as const;

  /** Human readable name of a resource icon in the given icon set, e.g. 'Unease' for wizKids. */
  export function iconLabel(set: string, icon: string): string {
    const textSet = imageSets[(set.endsWith('Text') ? set : `${set}Text`) as keyof typeof imageSets];
    const entry = textSet?.[icon as (typeof icons)[number]];
    return entry && entry.type === 'text' ? entry.text : icon;
  }

  export const imageSets = {
    zMan: {
      paranoia: { type: 'icon', imagePath: `${base}/icons/zMan/paranoia.png` },
      goodwill: { type: 'icon', imagePath: `${base}/icons/zMan/goodwill.png` },
      intrigue: { type: 'icon', imagePath: `${base}/icons/zMan/intrigue.png` },
      hope: { type: 'icon', imagePath: `${base}/icons/zMan/hope.png` },
      dispair: { type: 'icon', imagePath: `${base}/icons/zMan/dispair.png` },
    },
    wizKids: {
      paranoia: { type: 'icon', imagePath: `${base}/icons/wizKids/unease.svg` },
      goodwill: { type: 'icon', imagePath: `${base}/icons/wizKids/goodwill.svg` },
      intrigue: { type: 'icon', imagePath: `${base}/icons/wizKids/intrigue.svg` },
      hope: { type: 'icon', imagePath: `${base}/icons/zMan/hope.png` },
      dispair: { type: 'icon', imagePath: `${base}/icons/zMan/dispair.png` },
    },
    zManText: {
      paranoia: { type: 'text', text: `Paranoia` },
      goodwill: { type: 'text', text: `Goodwill` },
      intrigue: { type: 'text', text: `Intrigue` },
      hope: { type: 'text', text: `Hope` },
      dispair: { type: 'text', text: `Dispair` },
    },
    wizKidsText: {
      paranoia: { type: 'text', text: `Unease` },
      goodwill: { type: 'text', text: `Goodwill` },
      intrigue: { type: 'text', text: `Intrigue` },
      hope: { type: 'text', text: `Hope` },
      dispair: { type: 'text', text: `Dispair` },
    },
  } satisfies Record<
    string,
    Record<
      (typeof icons)[number],
      { type: 'icon'; imagePath: string } | { type: 'text'; text: string }
    >
  >;
</script>

<script lang="ts" generics="TKey extends string | undefined">
  import { onDestroy, onMount, tick } from 'svelte';
  import { getAlternative, getString, language } from '../routes/(site)/+layout.svelte';
  import { addTranslation } from '../storage';
  import {
    hasLocalTranslation,
    translationExists,
    type ObjectFromTaged,
    type ObjectFromTagedArray,
    type ObjectFromTagedVoid,
  } from '../translations';
  import markdownit, { type Options } from 'markdown-it';
  import markdomnItKdb from 'markdown-it-kbd';
  import { full as emoji } from 'markdown-it-emoji';
  import type { Renderer, Token } from 'markdown-it/index.js';
  import { base } from '$app/paths';
  import { enableTranslationUi, showTranslationMissingDialog } from '../routes/+layout.svelte';
  import {
    charactersLookup,
    incidentsLookup,
    isCharacterId,
    isKeywordId,
    isPlotId,
    isTagId,
    keywordsLookup,
    plotsLookup,
    rolesLookup,
    tagsLookup,
    tragedysLookup,
  } from '../data';
  import { isIncidentName } from '../model/incidents';
  import { isRoleName, singleRolenames } from '../model/roles';
  import { isTragedySetName } from '../model/tragedySets';
  import { browser } from '$app/environment';

  type Parameters = {
    translationKey:
      | (TKey & ObjectFromTaged<TKey>)
      | [TKey, ...ObjectFromTagedArray<TKey>]
      | undefined;
    block?: boolean;
    link?: boolean;
  };

  let { translationKey, block = false, link = false }: Parameters = $props();

  let key = $derived(
    Array.isArray(translationKey)
      ? (translationKey as [TKey, ...ObjectFromTagedArray<TKey>])[0]
      : typeof translationKey === 'string'
        ? translationKey
        : null
  );

  let parametrs = $derived(
    Array.isArray(translationKey)
      ? ((
          translationKey as [TKey, ...ObjectFromTagedArray<TKey>]
        )[1] as unknown as ObjectFromTagedVoid<TKey>)
      : undefined
  );

  let set = $derived(
    enableTranslationUi.iconSet in imageSets ? enableTranslationUi.iconSet : 'zMan'
  );

  // dual roles (two roles separated by '|') used by plots, e.g. keyPerson|brain
  const dualRoleIds = [
    ...new Set(
      Object.values(plotsLookup)
        .flatMap((plot) => Object.keys((plot as { roles?: Record<string, unknown> }).roles ?? {}))
        .filter((id) => id.includes('|') && isRoleName(id))
    ),
  ];

  const defs = Object.fromEntries([
    ...icons.map((icon) => [icon, icon] as const),
    ...Object.keys(charactersLookup).map((char) => [char, char] as const),
    ...Object.keys(incidentsLookup).map((char) => [char, char] as const),
    ...Object.keys(rolesLookup).map((char) => [char, char] as const),
    // dual roles (e.g. :keyPerson|brain:) used by the plots of Another Horizon R
    ...dualRoleIds.map((char) => [char, char] as const),
    ...Object.keys(plotsLookup).map((char) => [char, char] as const),
    ...Object.keys(tragedysLookup).map((char) => [char, char] as const),
    ...Object.keys(keywordsLookup).map((char) => [char, char] as const),
    ...Object.keys(tagsLookup).map((char) => [char, char] as const),
  ]);

  const md = $derived.by(() => {
    const md = markdownit({
      html: false,
      linkify: false,
      typographer: true,
    })
      .use(markdomnItKdb)
      .use(emoji, {
        defs,
        enabled: Object.keys(defs),
      });
    md.renderer.rules.emoji = (
      tokens: Token[],
      idx: number,
      options: Options,
      env: unknown,
      self: Renderer
    ) => {
      const token = tokens[idx];
      const emojiName = token.content;
      // If the emoji is not paranoia, return the default rendering
      if (emojiName in imageSets[set]) {
        const placholder = imageSets[set][emojiName as keyof (typeof imageSets)[typeof set]];
        if (placholder.type === 'text') {
          return placholder.text;
        } else if (placholder.type === 'icon') {
          const label = iconLabel(set, emojiName);
          return `<span class="emoji" title="${label}"><img src="${placholder.imagePath}" alt="${label}"></span>`;
        } else {
          return self.renderToken(tokens, idx, options);
        }
      }

      let alternativeName: string | undefined = undefined;

      if ($getAlternative(emojiName)) {
        alternativeName = $getAlternative(emojiName);
      }
      // Every reference gets the same markup: <span class="kw kw-KIND"> (inside a link when requested)
      const reference = (kind: string, id: string, rawName: string) => {
        const name = alternativeName ?? $getString(rawName);
        const chip = `<span class="kw kw-${kind}" title="${name}">${name}</span>`;
        return link ? `<a class="kw-link" href="${base}/wiki/${kind}/${id}">${chip}</a>` : chip;
      };

      if (isCharacterId(emojiName)) {
        return reference('character', emojiName, charactersLookup[emojiName].name);
      } else if (isIncidentName(emojiName)) {
        return reference('incident', emojiName, incidentsLookup[emojiName].name);
      } else if (isRoleName(emojiName)) {
        // a dual role (:keyPerson|brain:) swaps between its two roles: show both
        return singleRolenames(emojiName)
          .map((roleName) => reference('role', roleName, rolesLookup[roleName].name))
          .join(' / ');
      } else if (isPlotId(emojiName)) {
        return reference('plot', emojiName, plotsLookup[emojiName].name);
      } else if (isTragedySetName(emojiName)) {
        return reference('tragedy', emojiName, tragedysLookup[emojiName].name);
      } else if (isKeywordId(emojiName)) {
        return reference('keyword', emojiName, keywordsLookup[emojiName].name);
      } else if (isTagId(emojiName)) {
        return reference('tag', emojiName, tagsLookup[emojiName].name);
      }
      return `<span class="kw kw-unknown" title="Unknown keyword">${emojiName}</span>`;
      return self.renderToken(tokens, idx, options);
    };

    // add base to links

    const proxy = (tokens: Token[], idx: number, options: Options, env: unknown, self: Renderer) =>
      self.renderToken(tokens, idx, options);
    const defaultBulletListOpenRenderer = md.renderer.rules.link_open || proxy;

    md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
      const href = tokens[idx].attrGet('href');

      if (href && href.startsWith('/')) {
        tokens[idx].attrSet('href', `${base}${href}`);
      }
      return defaultBulletListOpenRenderer(tokens, idx, options, env, self);
    };

    return md;
  });

  export const getKeyToName = (key: string) => {
    return (
      Object.values({
        ...charactersLookup,
        ...keywordsLookup,
        ...plotsLookup,
        ...tagsLookup,
        ...incidentsLookup,
        ...rolesLookup,
        ...tragedysLookup,
      })
        .filter((x) => x.name == key)
        .map((x) => x.id)[0] ?? key
    );
  };

  function replacedNames(params: string): string {
    const original = getKeyToName(params);
    const altered = $getAlternative(original);
    if (altered) {
      return altered;
    }
    return params;
  }

  let text = $derived(
    block
      ? md.render(replacedNames($getString(key, parametrs)))
      : md.renderInline(replacedNames($getString(key, parametrs)))
  );
  let doesTranslationExists = $derived(translationExists($language, key));

  let isLocal = $derived(hasLocalTranslation($language, key));

  let highiligt = $derived(
    enableTranslationUi.highilghtMissing &&
      (!doesTranslationExists || (enableTranslationUi.editLocals && isLocal))
  );
</script>

{#if browser}
  {#if !highiligt}{@html text}{:else}
    <span
      class:interactive={enableTranslationUi.inlineEdit}
      onclick={() => {
        if (!enableTranslationUi.inlineEdit) {
          return;
        }
        showTranslationMissingDialog(translationKey, async () => {
          const tmp = translationKey;
          await tick();
          translationKey = undefined;
          await tick();
          translationKey = tmp;
        });
      }}
      class="missingTranslation">{@html text}</span
    >{/if}
{:else}
  {@html text}
{/if}

<style>
  /* Keywords written as :likeThis: in texts. Global, because the markup comes from {@html}. */
  :global(.kw) {
    font-weight: 600;
    border-bottom: 2px solid var(--kw-color, currentColor);
  }
  :global(.kw-character) { --kw-color: #b0531e; }
  :global(.kw-role) { --kw-color: #612503; }
  :global(.kw-incident) { --kw-color: #ffa978; }
  :global(.kw-plot) { --kw-color: #18738f; }
  :global(.kw-tragedy) { --kw-color: #18738f; }
  :global(.kw-keyword), :global(.kw-tag) { --kw-color: #888; border-bottom-style: dotted; }
  /* Card artwork keeps plain text */
  :global(.card .kw) { border-bottom: none; font-weight: inherit; }
  :global(.kw-unknown) { --kw-color: red; border-bottom-style: wavy; font-style: italic; }
  :global(a.kw-link) { text-decoration: none; color: inherit; }
  :global(a.kw-link:hover .kw) { background: color-mix(in srgb, var(--kw-color) 25%, transparent); }
  .missingTranslation {
    /* Style for missing translations with squiggly red underline */
    text-decoration: underline wavy var(--pico-mark-background-color);

    &.interactive {
      cursor: pointer;
    }
  }
</style>

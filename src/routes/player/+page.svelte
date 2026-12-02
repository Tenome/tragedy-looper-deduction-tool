<script lang="ts" module>
  type linkParameters = {
    tragedySet: TragedySetName;
    cast: readonly CharacterName[];
    incidents: readonly ScriptIncidentPlayer[];
    specialRules: readonly string[];
  };
  export function linkPlayerAid(params: linkParameters): string {
    return generateUrl(`${base}/player/`, params);
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import type { ScriptIncidentPlayer } from '../../model/script';
  import Table from '../../view/table.svelte';
  import type { CharacterName } from '../../model/characters';
  import type { TragedySetName } from '../../model/tragedySets';
  import './page.css';
  import './dialog.css';
  import { getString, languageOverride, navigationLanguage } from '../(site)/+layout.svelte';
  import { getDeployedLanguage } from '../../translations';
  import Translation, { iconLabel } from '../../view/translation.svelte';
  import { base } from '$app/paths';
  import { enableTranslationUi } from '../+layout.svelte';
  import { generateUrl, getParams } from '../../zipQueryHelper';
  import { createTrackerStore, playerAidKey, type TrackerStore } from '../../playerAidState';

  let searchParams: URLSearchParams | undefined;
  let table: Table | undefined;

  // Loop / day tracker, kept per script like the marks
  let tracker: TrackerStore | undefined;
  let trackerKey: string | undefined;
  $: if (tragedySet && cast && incidents && specialRules) {
    const key = playerAidKey({ tragedySet, cast, incidents, specialRules });
    if (key !== trackerKey) {
      trackerKey = key;
      tracker = createTrackerStore(key);
    }
  }

  // Dark mode: follows the system until the user picks one
  let dark = false;
  const darkStorageKey = 'tragedyLooperPlayerAidDark';
  function toggleDark() {
    dark = !dark;
    window.localStorage.setItem(darkStorageKey, dark ? '1' : '0');
  }

  onMount(() => {
    navigationLanguage.set(navigator.language?.split('-')[0] ?? 'en');

    const savedDark = window.localStorage.getItem(darkStorageKey);
    dark = savedDark !== null ? savedDark === '1' : window.matchMedia('(prefers-color-scheme: dark)').matches;

    searchParams = new URLSearchParams(document.location.search);

    // The print layout is a fixed A4 page and unusable on a phone: default to the touch-friendly
    // tablet layout unless the user explicitly asked for the print view (?print).
    if (window.innerWidth < 700 && !searchParams.has('tablet') && !searchParams.has('print')) {
      const params = new URLSearchParams(searchParams);
      params.append('tablet', '');
      params.append('touchTarget', '');
      window.location.replace(`?${params.toString()}`);
      return;
    }

    const pushState = history.pushState;
    history.pushState = function (data: any, unused: string, url?: string | URL | null) {
      pushState.apply(history, [data, unused, url]);
      searchParams = new URLSearchParams(document.location.search);
    };
  });

  $: parameters = (searchParams ? getParams(searchParams) : {}) as Partial<linkParameters>;
  $: tragedySet = parameters.tragedySet;
  $: cast = parameters.cast;
  $: incidents = parameters.incidents;
  $: specialRules = parameters.specialRules;
  $: tablet = searchParams?.has('tablet');
  $: touchTarget = searchParams?.has('touchTarget');

  let reversedTablet: URLSearchParams | undefined;
  let reversedTouchTarget: URLSearchParams | undefined;

  $: {
    if (searchParams) {
      reversedTablet = new URLSearchParams(searchParams);
      if (searchParams.has('tablet')) {
        reversedTablet.delete('tablet');
        reversedTablet.delete('touchTarget');
        reversedTablet.set('print', '');
      } else {
        reversedTablet.delete('print');
        reversedTablet.append('tablet', '');
      }
      reversedTouchTarget = new URLSearchParams(searchParams);
      if (searchParams.has('touchTarget')) {
        reversedTouchTarget.delete('touchTarget');
      } else {
        reversedTouchTarget.append('touchTarget', '');
      }
    }
  }
</script>

{#if tragedySet && cast && incidents && specialRules}
  <nav class="hide-on-print">
    <ul>
      <li>
        <a href="?{reversedTablet?.toString()}" data-sveltekit-reload>
          {#if tablet}<Translation translationKey={'Print View'} />{:else}<Translation
              translationKey={'Tablet View'}
            />{/if}</a
        >
      </li>
      {#if tablet}
        <li>
          <a href="?{reversedTouchTarget?.toString()}" data-sveltekit-reload>
            {#if touchTarget}<Translation translationKey={'Compact View'} />{:else}{$getString(
                'Touch optimized View'
              )}{/if}</a
          >
        </li>
      {/if}
      {#if tracker}
        <li>
          <div class="tracker">
            <button type="button" class="secondary" aria-label={$getString('Previous Day')} on:click={() => tracker?.previousDay()}>◀</button>
            <span>{$getString('Loop')} {$tracker?.loop} · {$getString('Day')} {$tracker?.day}</span>
            <button type="button" class="secondary" aria-label={$getString('Next Day')} on:click={() => tracker?.nextDay()}>▶</button>
            <button type="button" class="secondary" on:click={() => tracker?.nextLoop()}>{$getString('New loop')}</button>
          </div>
        </li>
      {/if}
      <li>
        <button type="button" class="secondary" on:click={() => table?.undo()}>{$getString('Undo')}</button>
      </li>
      <li>
        <button type="button" class="secondary" aria-pressed={dark} on:click={toggleDark}>
          {dark ? $getString('Light mode') : $getString('Dark mode')}
        </button>
      </li>
      <li>
        <details class="legend">
          <summary role="button">{$getString('Legend')}</summary>
          <div class="legend-panel">
            <p>{$getString('Tap a cell to cycle through the marks.')}</p>
            <div class="legend-list">
              <div><span class="mark">❓</span> {$getString('Unsure')}</div>
              <div><span class="mark">⭕</span> {$getString('Yes')}</div>
              <div><span class="mark">❌</span> {$getString('No')}</div>
            </div>
            {#if !enableTranslationUi.iconSet.endsWith('Text')}
              <div class="legend-list">
                {#each ['paranoia', 'goodwill', 'intrigue', 'hope', 'dispair'] as icon}
                  <div><Translation translationKey={`:${icon}:`} /> {iconLabel(enableTranslationUi.iconSet, icon)}</div>
                {/each}
              </div>
            {/if}
          </div>
        </details>
      </li>
      <li>
        <button
          type="button"
          class="secondary"
          on:click={() => {
            if (confirm($getString('Reset all marks on this sheet?'))) table?.resetMarks();
          }}>{$getString('Reset marks')}</button
        >
      </li>
      <li>
        <input
          list="languageOptions"
          bind:value={$languageOverride}
          placeholder="Language Override"
        />
        <datalist id="languageOptions">
          {#each getDeployedLanguage() as lang}
            <option value={lang}>{lang}</option>
          {/each}
        </datalist>
      </li>
    </ul>
  </nav>
  <Table
    bind:this={table}
    {tragedySet}
    {tracker}
    {dark}
    {cast}
    {incidents}
    {specialRules}
    {tablet}
    touchTarget={touchTarget && tablet}
  />
{:else}
  <div
    style="display: grid; justify-items: center; align-items: center; grid-template-rows: auto 1fr; height: 100vh;"
  >
    <h1><Translation translationKey={'Tragedy Looper Deduction overview'} /></h1>

    <p
      aria-busy="true"
      style="font-family: 'Lucida Sans', 'Lucida Sans Regular', 'Lucida Grande', 'Lucida Sans Unicode', Geneva, Verdana, sans-serif; font-size: xx-large;"
    >
      <Translation translationKey={'Rendering'} />
    </p>
  </div>
{/if}

<style lang="scss">
  * {
    box-sizing: border-box;
  }
  nav {
    top: 0px;
    position: sticky;
    z-index: 998;
    width: fit-content;
    background-color: var(--background);
    border-right: 1px solid lightgray;
    border-bottom: 1px solid lightgray;
    padding: 1em;
    border-bottom-right-radius: var(--border-radius);

    --pico-primary: hsl(195, 85%, 41%);
    --pico-primary-hover: hsl(195, 90%, 32%);
    --pico-primary-focus: rgba(16, 149, 193, 0.125);
    --pico-primary-inverse: #fff;

    --font-family:
      system-ui, -apple-system, 'Segoe UI', 'Roboto', 'Ubuntu', 'Cantarell', 'Noto Sans',
      sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji';
    --line-height: 1.5;
    --font-weight: 400;
    --font-size: 16px;
    --border-radius: 0.25rem;
    --border-width: 1px;
    --outline-width: 3px;
    --spacing: 1rem;
    --typography-spacing-vertical: 1.5rem;
    --block-spacing-vertical: calc(var(--spacing) * 2);
    --block-spacing-horizontal: var(--spacing);
    --grid-spacing-vertical: 0;
    --grid-spacing-horizontal: var(--spacing);
    --form-element-spacing-vertical: 0.75rem;
    --form-element-spacing-horizontal: 1rem;
    --nav-element-spacing-vertical: 1rem;
    --nav-element-spacing-horizontal: 0.5rem;
    --nav-link-spacing-vertical: 0.5rem;
    --nav-link-spacing-horizontal: 0.5rem;
    --form-label-font-weight: var(--font-weight);
    --transition: 0.2s ease-in-out;
    --modal-overlay-backdrop-filter: blur(0.25rem);

    .tracker {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      color: black;
      white-space: nowrap;
      button {
        margin: 0;
        width: auto;
      }
    }

    .legend {
      position: relative;
      margin: 0;
      summary {
        margin: 0;
        padding: var(--form-element-spacing-vertical) var(--form-element-spacing-horizontal);
        list-style: none;
        &::after {
          display: none;
        }
      }
      .legend-panel {
        position: absolute;
        top: 100%;
        left: 0;
        z-index: 999;
        min-width: 14rem;
        margin-top: 0.5rem;
        padding: 0.75rem 1rem;
        background: var(--background);
        border: 1px solid lightgray;
        border-radius: var(--border-radius);
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
        color: black;
      }
      .legend-list {
        display: grid;
        gap: 0.25rem;
        margin-top: 0.5rem;
      }
      .mark {
        display: inline-block;
        width: 1.5em;
      }
    }

    ul {
      list-style: none;
      padding: 0px;
      display: grid;
      grid-auto-flow: column;
      gap: var(--form-element-spacing-vertical);
      li {
        background-color: lightblue;
        display: contents;
        a {
          border-radius: 1em;
          border: 1px solid red;
          padding: 0.4em;

          --background-color: var(--pico-primary);
          --border-color: var(--pico-primary);
          --color: var(--pico-primary-inverse);
          --box-shadow: var(--button-box-shadow, 0 0 0 rgba(0, 0, 0, 0));
          padding: var(--form-element-spacing-vertical) var(--form-element-spacing-horizontal);
          border: var(--border-width) solid var(--border-color);
          border-radius: var(--border-radius);
          outline: none;
          background-color: var(--background-color);
          box-shadow: var(--box-shadow);
          color: var(--color);
          font-weight: var(--font-weight);
          font-size: 1rem;
          line-height: var(--line-height);
          text-align: center;
          cursor: pointer;
          transition:
            background-color var(--transition),
            border-color var(--transition),
            color var(--transition),
            box-shadow var(--transition);

          &:is([aria-current], :hover, :active, :focus) {
            --background-color: var(--pico-primary-hover);
            --border-color: var(--pico-primary-hover);
            --box-shadow: var(--button-hover-box-shadow, 0 0 0 rgba(0, 0, 0, 0));
            --color: var(--pico-primary-inverse);
          }
          &:focus {
            --box-shadow:
              var(--button-hover-box-shadow, 0 0 0 rgba(0, 0, 0, 0)),
              0 0 0 var(--outline-width) var(--pico-primary-focus);
          }
        }
      }
    }

    @media (max-width: 700px) {
      position: static; /* on a phone the nav would take a quarter of the screen */
      width: 100%;
      padding: 0.4rem;
      border-right: none;
      border-bottom-right-radius: 0;
      --form-element-spacing-vertical: 0.4rem;
      --form-element-spacing-horizontal: 0.6rem;

      ul {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        margin: 0;
      }
      a,
      button,
      summary,
      input {
        font-size: 0.85rem;
        margin: 0;
      }
      input {
        width: 9rem;
      }
      .legend .legend-panel {
        position: fixed;
        left: 0.5rem;
        right: 0.5rem;
        top: auto;
        min-width: 0;
      }
    }
  }
</style>

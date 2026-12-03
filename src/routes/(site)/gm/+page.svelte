<script lang="ts">
  import { distinct, join, keys } from '../../../misc';
  import { unzip } from 'gzip-js';
	import { scripts as scriptLookup, isScriptName } from '../../../model/script';
  import { page } from '$app/stores';
  import { onMount } from 'svelte';
  import { base } from '$app/paths';
  import '@picocss/pico/css/pico.css';
  import GmHelper from './gmHelper.svelte';
  import { getString } from '../+layout.svelte';
  import Translation from '../../../view/translation.svelte';
  import type { Script } from '../../../scripts.g';

	$: scripts = Object.values(scriptLookup);

  let selectedScript: Script | undefined;

  let searchParams: URLSearchParams | undefined;

  onMount(() => {
    searchParams = new URLSearchParams(document.location.search);
    const pushState = history.pushState;
    history.pushState = function (data: any, unused: string, url?: string | URL | null) {
      pushState.apply(history, [data, unused, url]);
      searchParams = new URLSearchParams(document.location.search);
    };
  });

  $: setNumber = parseInt(searchParams?.get('setNumber') ?? '-1');
  $: setName = searchParams?.get('setName');
  $: title = searchParams?.get('title');
  $: author = searchParams?.get('author');

  $: serilizedScript = searchParams?.get('script');
  $: zippedScript = searchParams?.get('scriptz');

  function unzipScript(text: string): Script | undefined {
    try {
      const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder('utf-8').decode(new Uint8Array(unzip(bytes))));
    } catch (error) {
      console.error('Could not read the script from the link', error);
      return undefined;
    }
  }

  $: {
    if (setName && setNumber > -1) {
      selectedScript = scripts.filter(
        (x) => x.set?.some((x) => x.name == setName) && x.set?.some((x) => x.number == setNumber)
      )[0];
    } else if (isScriptName(title)) {
			selectedScript = scriptLookup[title];
    } else if (zippedScript != undefined) {
      selectedScript = unzipScript(zippedScript);
    } else if (serilizedScript != undefined) {
      selectedScript = JSON.parse(serilizedScript);
    }
  }
</script>

<div class="gm-page">
<div class="hide-on-print" style="display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap;">
  <h1 style="margin: 0;"><Translation translationKey={'Mastermind Aid'} /></h1>
  <button class="outline" style="width: auto;" on:click={() => window.print()}>
    {$getString('Print')}
  </button>
</div>

{#if selectedScript}
  <GmHelper {selectedScript} />
{:else}
  No Script
{/if}
</div>

<style>
  @media print {
    :global(body:has(.gm-page) nav),
    :global(.gm-page .hide-on-print) {
      display: none !important;
    }
    :global(body:has(.gm-page)) {
      background: white;
      color: black;
    }
    :global(.gm-page tr) {
      break-inside: avoid;
    }
  }
</style>

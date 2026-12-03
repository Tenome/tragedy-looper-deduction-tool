<script lang="ts">
  import type { Snippet } from 'svelte';
  import { base } from '$app/paths';
  import type { Script } from '../../../scripts.g';
  import {
    createList,
    deleteList,
    describeMissingScript,
    findScript,
    moveInList,
    removeFromList,
    renameList,
    scriptLists,
    shareQuery,
    sharedListParameter,
    sharedListZipParameter,
    uniqueListName,
    type ScriptList,
  } from '../../../scriptLists';
  import Translation from '../../../view/translation.svelte';
  import { getString } from '../+layout.svelte';

  type Props = {
    /** every script a list entry may refer to (built-in and own scripts) */
    scripts: readonly Script[];
    /** a list opened from a shared link */
    shared: Pick<ScriptList, 'name' | 'scripts'> | undefined;
    entry: Snippet<[Script]>;
  };
  let { scripts, shared = $bindable(), entry }: Props = $props();

  let selectedId = $state(undefined as string | undefined);
  let selected = $derived(
    $scriptLists.find((x) => x.id === selectedId) ?? $scriptLists[0]
  );

  let newName = $state('');
  let renaming = $state(false);
  let renameValue = $state('');
  let shouldDelete = $state(undefined as ScriptList | undefined);
  let copied = $state(false);

  let shareLink = $derived(
    selected && typeof window !== 'undefined'
      ? `${window.location.origin}${base}/script/${shareQuery(selected)}`
      : ''
  );

  let sharedAlreadySaved = $derived(
    shared
      ? $scriptLists.find(
          (x) =>
            x.name === shared!.name &&
            x.scripts.length === shared!.scripts.length &&
            x.scripts.every((s, i) => s === shared!.scripts[i])
        )
      : undefined
  );

  function create(event: SubmitEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (name.length === 0) {
      return;
    }
    selectedId = createList(uniqueListName(name, $scriptLists)).id;
    newName = '';
  }

  function closeShared() {
    shared = undefined;
    const url = new URL(window.location.href);
    url.searchParams.delete(sharedListParameter);
    url.searchParams.delete(sharedListZipParameter);
    url.searchParams.set('tab', 'lists');
    history.replaceState(history.state, '', url);
  }

  function saveShared() {
    if (!shared) {
      return;
    }
    selectedId = createList(uniqueListName(shared.name, $scriptLists), shared.scripts).id;
    closeShared();
  }

  function focus(element: HTMLInputElement) {
    element.focus();
    element.select();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareLink);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch (error) {
      console.error('Could not copy link', error);
    }
  }
</script>

<dialog open={shouldDelete !== undefined}>
  <article>
    <header>
      <h2><Translation translationKey={'Delete list'} /></h2>
    </header>
    <p>
      {$getString('Delete the list {name}?', { name: shouldDelete?.name ?? '' })}
    </p>
    <footer>
      <button class="outline" onclick={() => (shouldDelete = undefined)}
        ><Translation translationKey={'Cancel'} /></button
      >
      <button
        onclick={() => {
          if (shouldDelete) {
            deleteList(shouldDelete.id);
          }
          shouldDelete = undefined;
        }}><Translation translationKey={'Delete'} /></button
      >
    </footer>
  </article>
</dialog>

{#if shared}
  <article class="shared">
    <header>
      <small><Translation translationKey={'Shared list'} /></small>
      <h2>{shared.name}</h2>
    </header>
    <ol>
      {#each shared.scripts as id}
        {@const script = findScript(id, scripts)}
        <li>
          {#if script}
            {#if script.catalogNumber}<code class="catalog">{script.catalogNumber}</code>{/if}
            <Translation translationKey={script.title} />
            <Translation translationKey={'by'} />
            {script.creator}
          {:else}
            <span class="missing"
              >{describeMissingScript(id)} – <Translation translationKey={'Script not found'} /></span
            >
          {/if}
        </li>
      {:else}
        <li><Translation translationKey={'This list is empty.'} /></li>
      {/each}
    </ol>
    <footer class="actions">
      {#if sharedAlreadySaved}
        <span><Translation translationKey={'You already saved this list.'} /></span>
        <button
          onclick={() => {
            selectedId = sharedAlreadySaved!.id;
            closeShared();
          }}><Translation translationKey={'Open list'} /></button
        >
      {:else}
        <button onclick={saveShared}><Translation translationKey={'Save to my lists'} /></button>
      {/if}
      <button class="outline" onclick={closeShared}><Translation translationKey={'Dismiss'} /></button>
    </footer>
  </article>
{/if}

<article>
  <header>
    <h2><Translation translationKey={'Your lists'} /></h2>
  </header>
  <form onsubmit={create}>
    <fieldset role="group">
      <input
        type="text"
        bind:value={newName}
        placeholder={$getString('New list')}
        aria-label={$getString('New list')}
      />
      <button type="submit" disabled={newName.trim().length === 0}
        ><Translation translationKey={'Create list'} /></button
      >
    </fieldset>
  </form>
  {#if $scriptLists.length === 0}
    <p>
      <Translation
        translationKey={'No lists yet. Create one here, or use the ☆ button next to a script.'}
      />
    </p>
  {:else}
    <div class="chooser">
      {#each $scriptLists as list (list.id)}
        <button
          class:outline={list.id !== selected?.id}
          class="secondary"
          aria-pressed={list.id === selected?.id}
          onclick={() => {
            selectedId = list.id;
            renaming = false;
          }}>{list.name} <small>({list.scripts.length})</small></button
        >
      {/each}
    </div>
  {/if}
</article>

{#if selected}
  <article>
    <header>
      {#if renaming}
        <form
          onsubmit={(event) => {
            event.preventDefault();
            renameList(selected.id, renameValue);
            renaming = false;
          }}
        >
          <fieldset role="group">
            <input
              type="text"
              bind:value={renameValue}
              aria-label={$getString('List name')}
              use:focus
            />
            <button type="submit" disabled={renameValue.trim().length === 0}
              ><Translation translationKey={'Save'} /></button
            >
            <button type="button" class="outline" onclick={() => (renaming = false)}
              ><Translation translationKey={'Cancel'} /></button
            >
          </fieldset>
        </form>
      {:else}
        <h2>{selected.name}</h2>
      {/if}
      <div class="actions">
        <button
          class="outline"
          onclick={() => {
            renameValue = selected.name;
            renaming = true;
          }}><Translation translationKey={'Rename'} /></button
        >
        <button class="outline" onclick={() => (shouldDelete = selected)}
          ><Translation translationKey={'Delete'} /></button
        >
      </div>
    </header>

    {#each selected.scripts as id, i (id)}
      {@const script = findScript(id, scripts)}
      <div class="entry">
        <div class="content">
          {#if script}
            {@render entry(script)}
          {:else}
            <p class="missing">
              {describeMissingScript(id)} – <Translation translationKey={'Script not found'} />
            </p>
          {/if}
        </div>
        <div class="controls">
          <button
            class="outline secondary"
            disabled={i === 0}
            aria-label={$getString('Move up')}
            title={$getString('Move up')}
            onclick={() => moveInList(selected.id, id, -1)}>▲</button
          >
          <button
            class="outline secondary"
            disabled={i === selected.scripts.length - 1}
            aria-label={$getString('Move down')}
            title={$getString('Move down')}
            onclick={() => moveInList(selected.id, id, 1)}>▼</button
          >
          <button
            class="outline secondary"
            aria-label={$getString('Remove from list')}
            title={$getString('Remove from list')}
            onclick={() => removeFromList(selected.id, id)}>✕</button
          >
        </div>
      </div>
    {:else}
      <p>
        <Translation
          translationKey={'This list is empty. Use the ☆ button next to a script to add it.'}
        />
      </p>
    {/each}

    <footer>
      <label for="share-link"><Translation translationKey={'Share this list'} /></label>
      <fieldset role="group">
        <input
          id="share-link"
          type="text"
          readonly
          value={shareLink}
          onfocus={(event) => event.currentTarget.select()}
        />
        <button onclick={copyLink}
          >{#if copied}<Translation translationKey={'Copied'} />{:else}<Translation
              translationKey={'Copy link'}
            />{/if}</button
        >
      </fieldset>
      <small
        ><Translation
          translationKey={'Anyone who opens the link sees the list and can save it in their own browser. Lists are only stored in this browser.'}
        /></small
      >
    </footer>
  </article>
{/if}

<style>
  .catalog {
    font-size: 0.75em;
    padding: 0.1em 0.4em;
    margin-right: 0.3em;
    white-space: nowrap;
  }
  .missing {
    opacity: 0.6;
    font-style: italic;
  }
  .shared {
    border: 1px solid var(--pico-primary);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    button {
      width: auto;
      margin: 0;
    }
  }
  header {
    h2 {
      margin-bottom: 0.5rem;
      overflow-wrap: anywhere;
    }
  }
  .chooser {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    button {
      width: auto;
      margin: 0;
      padding: 0.3rem 0.8rem;
      max-width: 100%;
      overflow-wrap: anywhere;
    }
  }
  .entry {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    border-bottom: 1px solid var(--pico-muted-border-color);
    padding: 0.5rem 0;
    .content {
      flex: 1 1 auto;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .controls {
      display: flex;
      flex-shrink: 0;
      gap: 0.25rem;
      button {
        width: 2rem;
        height: 2rem;
        padding: 0;
        margin: 0;
        font-size: 0.8rem;
      }
    }
  }
  @media (max-width: 576px) {
    .entry .controls {
      flex-direction: column;
    }
  }
  footer fieldset {
    margin-bottom: 0.25rem;
  }
  fieldset[role='group'] button {
    width: auto;
    white-space: nowrap;
  }
</style>

<script lang="ts">
  import type { Script } from '../../../scripts.g';
  import {
    addToList,
    createList,
    removeFromList,
    scriptId,
    scriptLists,
    uniqueListName,
  } from '../../../scriptLists';
  import { getString } from '../+layout.svelte';

  /** Dropdown to put a script on the user's lists or take it off them. */
  let { script }: { script: Pick<Script, 'title' | 'creator' | 'catalogNumber'> } = $props();

  let id = $derived(scriptId(script));
  let count = $derived($scriptLists.filter((x) => x.scripts.includes(id)).length);

  let open = $state(false);
  let newName = $state('');
  let element: HTMLDetailsElement | undefined = $state();

  function create(event: SubmitEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (name.length === 0) {
      return;
    }
    createList(uniqueListName(name, $scriptLists), [id]);
    newName = '';
  }
</script>

<svelte:window
  onclick={(event) => {
    if (open && element && !element.contains(event.target as Node)) {
      open = false;
    }
  }}
  onkeydown={(event) => {
    if (open && event.key === 'Escape') {
      open = false;
    }
  }}
/>

<details class="dropdown list-menu" bind:open bind:this={element}>
  <summary
    role="button"
    class="outline secondary"
    class:in-list={count > 0}
    title={$getString('Add to list')}
    aria-label={$getString('Add to list')}
  >
    {#if count > 0}★ {count}{:else}☆{/if}
  </summary>
  {#if open}
    <ul>
      {#each $scriptLists as list (list.id)}
        <li>
          <label>
            <input
              type="checkbox"
              checked={list.scripts.includes(id)}
              onchange={(event) => {
                if (event.currentTarget.checked) {
                  addToList(list.id, id);
                } else {
                  removeFromList(list.id, id);
                }
              }}
            />
            {list.name}
          </label>
        </li>
      {/each}
      <li>
        <form onsubmit={create}>
          <fieldset role="group">
            <input
              type="text"
              bind:value={newName}
              placeholder={$getString('New list')}
              aria-label={$getString('New list')}
            />
            <button type="submit" disabled={newName.trim().length === 0}>+</button>
          </fieldset>
        </form>
      </li>
    </ul>
  {/if}
</details>

<style>
  details.list-menu {
    display: inline-block;
    width: auto;
    margin: 0 0 0 0.25rem;
    vertical-align: middle;

    summary {
      height: auto;
      padding: 0.1rem 0.5rem;
      font-size: 0.85em;
      line-height: 1.4;
      white-space: nowrap;

      &::after {
        display: none;
      }
      &.in-list {
        color: var(--pico-primary);
        border-color: var(--pico-primary);
      }
    }

    ul {
      min-width: 16rem;
      max-width: min(22rem, calc(100vw - 2rem));
      z-index: 10;
      font-size: 1rem;
      font-weight: normal;
      line-height: 1.5;
    }

    li label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
      cursor: pointer;
      input {
        margin: 0;
        flex-shrink: 0;
      }
    }

    form,
    fieldset {
      margin: 0;
    }
    fieldset input {
      font-size: 0.9em;
      padding: 0.3rem 0.5rem;
      height: auto;
    }
    fieldset button {
      padding: 0.3rem 0.8rem;
    }
  }
</style>

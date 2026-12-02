<script lang="ts">
	import type { PlayerAidStore } from '../playerAidState';

	/** Cell identity and store are optional: without them the cell is not persisted. */
	export let id: string | undefined = undefined;
	export let marks: PlayerAidStore | undefined = undefined;
	/** What this cell is about, e.g. "Nurse – Friend", for screen readers. */
	export let label = '';

	const states = [' ', '❓', '⭕', '❌'];
	const stateNames = ['not marked', 'unsure', 'yes', 'no'];
	let localState = 0;

	$: currentState = id && marks ? ($marks?.[id] ?? 0) : localState;

	function next() {
		const state = (currentState + 1) % states.length;
		if (id && marks) {
			marks.setMark(id, state);
		} else {
			localState = state;
		}
	}
</script>

<button
	class="click hide-on-print"
	aria-label="{label ? label + ': ' : ''}{stateNames[currentState]}"
	on:click={() => next()}
>
	<div>
		{states[currentState]}
	</div>
</button>

<style lang="scss">
	.click {
        background-color: transparent;
        border: 1px solid transparent;
        padding: 0px;
		font-size: 100%;
		display: grid;
		justify-items: center;
		align-items: center;
		width: 100%;
		height: 100%;

        &:hover{
            border: 1px solid var(--character-background-color);
        }
        &:active{
            background-color: var(--character-background-color);
        }
	}

	.click {
		touch-action: manipulation; /* no double-tap zoom delay when marking quickly */
	}

	:global(.touchTarget) .click {
		font-size: large;
		min-width: 2rem;
		min-height: 2rem;
	}

	@media (max-width: 700px) {
		:global(.touchTarget) .click {
			min-width: 1.9rem;
			min-height: 2.25rem;
		}
	}
</style>

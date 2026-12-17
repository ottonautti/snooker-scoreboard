<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang='ts'>
  import { valid_names } from '../Settings.ts';
  import type { Settings } from '../Settings.ts';

  interface Props {
    settings: Settings;
    onstart: () => void;
    oncancel?: () => void;
  }

  let { settings = $bindable(), onstart, oncancel = null }: Props = $props();

  let valid: boolean = $derived(valid_names(settings.names));

  function submit(e: SubmitEvent): void {
    e.preventDefault();
    if (valid)
      onstart();
  }
</script>

<form class='setup' onsubmit={submit}>
  <div class='title'>Snooker Shoot Out</div>

  {#each [0, 1] as pid}
    <div class='player {pid === 0 ? "left" : "right"}'>
      <input class='name' class:invalid={!settings.names[pid].trim()}
             maxlength=20 placeholder='name' bind:value={settings.names[pid]} />
      <button type='button' class='breaks' class:on={settings.breaker === pid}
              onclick={() => settings.breaker = pid}>
        {settings.breaker === pid ? 'Breaks' : ' '}
      </button>
    </div>
  {/each}

  <div class='actions'>
    {#if oncancel}
      <button type='button' class='button' onclick={oncancel}>Back</button>
    {/if}
    <button type='submit' class='button primary' disabled={!valid}>Start</button>
  </div>
  <div class='hint'>Enter: start &middot; the lag winner decides who breaks</div>
</form>

<style>
  .setup {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto 1fr auto auto;
    gap: 3vh 4vw;
    padding: 4vh 4vw;
    background: #000;
    color: #fff;
    text-align: center;
    font-weight: 700;
  }

  .title {
    grid-column: 1 / 3;
    font-size: min(5vw, 9vh);
    text-transform: uppercase;
    color: #2fe07a;
  }

  .player {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3vh;
  }

  .name {
    width: 100%;
    box-sizing: border-box;
    background: #111;
    color: #fff;
    border: 0.5vh solid #444;
    border-radius: 2vh;
    padding: 2vh 1vw;
    font: inherit;
    font-size: min(5vw, 9vh);
    text-align: center;
    text-transform: uppercase;
  }

  .name:focus {
    outline: none;
    border-color: #2fe07a;
  }

  .name.invalid {
    border-color: #ff2a2a;
  }

  .breaks {
    font: inherit;
    font-size: min(3vw, 6vh);
    text-transform: uppercase;
    padding: 1.5vh;
    border-radius: 2vh;
    border: 0.5vh solid #333;
    background: #111;
    color: #fff;
    cursor: pointer;
  }

  .breaks.on {
    background: #0c4a2c;
    border-color: #2fe07a;
  }

  .breaks:focus-visible, .button:focus-visible {
    outline: 0.5vh solid #fff;
  }

  .actions {
    grid-column: 1 / 3;
    display: flex;
    justify-content: center;
    gap: 4vw;
  }

  .button {
    font: inherit;
    font-size: min(4vw, 8vh);
    text-transform: uppercase;
    padding: 1.5vh 6vw;
    border-radius: 2vh;
    border: none;
    background: #333;
    color: #fff;
    cursor: pointer;
  }

  .button.primary {
    background: #2fe07a;
    color: #000;
  }

  .button:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .hint {
    grid-column: 1 / 3;
    font-size: min(1.8vw, 3.2vh);
    font-weight: 400;
    color: #777;
  }
</style>

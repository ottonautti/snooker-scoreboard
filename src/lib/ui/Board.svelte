<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Full-screen scoreboard, built to be read from several meters away. -->
<script lang='ts'>
  import { cubicOut } from 'svelte/easing';
  import Ball from './Ball.svelte';
  import { KEY_HELP } from '../input/keyboard.ts';
  import type { View } from '../shootout/Controller.ts';

  interface Props {
    view: View;
    ontapplayer: (pid: number) => void;
  }

  let { view, ontapplayer }: Props = $props();

  function player_class(pid: number): string {
    const c: string[] = ['player', pid === 0 ? 'left' : 'right'];

    if (view.phase === 'over')
      c.push(view.winner === pid ? 'winner' : 'dim');
    else if (view.phase === 'tie')
      c.push(view.selected === pid ? 'selected' : 'tie');
    else if (view.striker === pid)
      c.push('striker');
    else
      c.push('dim');

    return c.join(' ');
  }

  // Where the balls of the current shot were before the latest update.
  let origins: Map<string, DOMRect> = new Map();

  // Changes only when the balls do, not on every tick of the clocks.
  const balls_key: string = $derived(JSON.stringify([view.shot_balls, view.history]));

  $effect.pre(() => {
    void balls_key;
    origins = new Map([...document.querySelectorAll<HTMLElement>('.now .slot')].map(
      (e) => [e.dataset.key, e.getBoundingClientRect()]));
  });

  // A long break runs off the left of its row: fade the earliest balls.
  // Offsets: not moved by a ball flying in.
  $effect(() => {
    void balls_key;
    for (const run of document.querySelectorAll<HTMLElement>('.visit .run')) {
      const first: HTMLElement = run.firstElementChild as HTMLElement;
      const last: HTMLElement = run.lastElementChild as HTMLElement;
      const width: number = first ? last.offsetLeft + last.offsetWidth - first.offsetLeft : 0;
      run.parentElement.classList.toggle('long', width > run.clientWidth + 1);
    }
  });

  // Moves a ball from below the score to its place in the history.
  function from_shot(node: HTMLElement, key: string) {
    const from: DOMRect = origins.get(key);
    const to: DOMRect = node.getBoundingClientRect();

    if (!from || !to.width)
      return { duration: 0 };
    return {
      duration: 450,
      easing: cubicOut,
      css: (_t: number, u: number) => `transform-origin: 0 0; transform: `
        + `translate(${u * (from.x - to.x)}px, ${u * (from.y - to.y)}px) `
        + `scale(${1 + u * (from.width / to.width - 1)})`,
    };
  }
</script>

<div class='board' class:paused={view.paused}>
  {#each [0, 1] as pid}
    <div class={player_class(pid)} onclick={() => ontapplayer(pid)}>
      <div class='name'>{view.names[pid]}</div>
      <div class='score'>{view.scores[pid]}</div>
      <div class='now'>
        {#if view.preview === pid}
          <div class='penalty'>+{view.foul_penalty}</div>
        {:else if view.striker === pid}
          {#each view.shot_balls.balls as value, i (view.shot_balls.first + i)}
            {@const key = `${pid}-${view.shot_balls.first + i}`}
            <span class='slot' data-key={key}><Ball {value} /></span>
          {/each}
        {/if}
      </div>
      <div class='history'>
        {#each view.history[pid] as row (row.first)}
          <div class='visit'>
            <div class='run'>
              {#each row.balls as value, i (row.first + i)}
                {@const key = `${pid}-${row.first + i}`}
                <span class='slot' in:from_shot|global={key}><Ball {value} /></span>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/each}

  <div class='center'>
    <div class='frame-clock level-{view.frame_level}'>{view.frame_text}</div>
    {#if view.foul_title}
      <div class='foul'>{#each view.foul_title.split(' ') as word}<div>{word}</div>{/each}</div>
    {/if}
    <div class='shot shot-{view.shot_level}' class:small={view.foul_title !== ''}>
      <div class='shot-clock'>{view.shot_level === 'held' ? '•' : view.shot_text}</div>
      <div class='shot-bar'><div style='width: {view.shot_fraction * 100}%'></div></div>
    </div>
  </div>

  <div class='banner level-{view.banner_level}'>{view.banner}</div>
  <div class='hint'>{view.hint}</div>
  <div class='keys'>
    {#each KEY_HELP as k}
      <span><kbd>{k.label}</kbd> {k.short}</span>
    {/each}
  </div>
</div>

<style>
  .board {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr 0.9fr 1fr;
    grid-template-rows: 1fr auto auto auto;
    background: #000;
    color: #fff;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-transform: uppercase;
    text-align: center;
    user-select: none;
    -webkit-user-select: none;
    overflow: hidden;
  }

  /* Players */

  .player {
    grid-row: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    min-width: 0;
    border-top: 2.5vh solid transparent;
  }

  .left {
    grid-column: 1;
  }

  .right {
    grid-column: 3;
  }

  .striker {
    background: #0c4a2c;
    border-top-color: #2fe07a;
  }

  .dim {
    color: #4a4a4a;
  }

  .winner {
    background: #5c4700;
    border-top-color: #ffc400;
  }

  .tie {
    border-top-color: #2f6bff;
  }

  .selected {
    background: #10306e;
    border-top-color: #5a8cff;
  }

  .name {
    flex: none;
    line-height: 1.1;
    font-size: min(5vw, 9vh);
    max-width: 95%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .score {
    font-size: min(17vw, 30vh);
    line-height: 1;
  }

  /* Balls of the current shot, or a penalty awaiting confirmation */
  .now {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.12em;
    flex: none;
    height: 13vh;
    font-size: min(7vw, 11.5vh);
    line-height: 1;
  }

  .slot {
    display: inline-flex;
    flex: none;
  }

  .penalty {
    font-size: min(9.5vw, 14vh);
    color: #ffe100;
    animation: blink 1s steps(1) infinite;
  }

  /* Balls of the latest visits, newest on top: three rows and half of the
     fourth, faded */
  .history {
    --row: 5vh;
    flex: none;
    width: 100%;
    height: calc(3.5 * var(--row));
    /* Cut the bottom only: balls come in from above */
    clip-path: inset(-100vh 0 0 0);
  }

  /* Centred, but if too long the right end stays and the rest runs off to
     the left */
  .visit {
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    padding: 0 4%;
    height: var(--row);
    font-size: calc(0.86 * var(--row));
    line-height: 1;
  }

  .run {
    display: flex;
    justify-content: flex-end;
    min-width: 0;
    max-width: 100%;
    gap: 0.12em;
  }

  .visit.long {
    /* Horizontal only: balls coming in from above stay visible */
    mask: linear-gradient(to right, transparent 4%, #000 40%) 0 0 / 100% 100% repeat-y;
    mask-clip: no-clip;
  }

  .visit:nth-child(4) {
    opacity: 0.4;
  }

  .dim .history {
    opacity: 0.6;
  }

  @keyframes blink {
    60% {
      opacity: 0.1;
    }
  }

  /* Clocks */

  .center {
    grid-row: 1;
    grid-column: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-around;
    min-width: 0;
    touch-action: none;
  }

  .frame-clock {
    font-size: min(9vw, 18vh);
    line-height: 1;
  }

  .shot {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
  }

  .shot-clock {
    font-size: min(19vw, 42vh);
    line-height: 1;
    min-height: 1em;
  }

  .shot-bar {
    width: 80%;
    height: 2vh;
    background: #222;
    border-radius: 1vh;
    overflow: hidden;
  }

  .shot-bar > div {
    height: 100%;
    background: currentColor;
  }

  .shot-hidden .shot-clock,
  .shot-hidden .shot-bar {
    visibility: hidden;
  }

  .shot-held {
    color: #4a4a4a;
  }

  .shot-held .shot-bar {
    visibility: hidden;
  }

  .shot-warn {
    color: #ffb000;
  }

  .shot-expired {
    color: #ff2a2a;
  }

  .shot-expired .shot-bar {
    visibility: hidden;
  }

  .small .shot-clock {
    font-size: min(13vw, 28vh);
  }

  .foul {
    font-size: min(8.5vw, 16vh);
    line-height: 1;
    color: #ff2a2a;
  }

  /* Banner and hint for the marker */

  .banner {
    grid-column: 1 / 4;
    font-size: min(6vw, 10vh);
    min-height: 1.3em;
    line-height: 1.3;
  }

  .hint {
    grid-column: 1 / 4;
    font-size: min(1.8vw, 3.2vh);
    min-height: 1.6em;
    line-height: 1.6;
    color: #777;
    text-transform: none;
    font-weight: 400;
  }

  /* All key bindings, always visible to the marker at the laptop */

  .keys {
    grid-column: 1 / 4;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4vh 1.4vw;
    padding: 0.8vh 1vw 1.2vh;
    font-size: max(11px, min(1.05vw, 2vh));
    font-weight: 400;
    text-transform: none;
    color: #999;
  }

  .keys span {
    white-space: nowrap;
  }

  kbd {
    font: inherit;
    font-weight: 700;
    color: #fff;
    border: 1px solid #666;
    border-radius: 0.3em;
    padding: 0 0.4em;
  }

  .level-warn {
    color: #ffb000;
  }

  .level-alert {
    color: #ff2a2a;
  }

  .level-edit {
    color: #ffe100;
  }

  .banner.level-ok {
    color: #2fe07a;
  }

  .paused .center {
    opacity: 0.35;
  }
</style>

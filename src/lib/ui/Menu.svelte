<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script module lang='ts'>
  export interface MenuItem {
    label: string;
    enabled: boolean;
    action: () => void;
  }
</script>

<script lang='ts'>
  interface Props {
    items: MenuItem[];
  }

  let { items }: Props = $props();

  // Up/down move between the buttons; Enter activates (native button).
  function keydown(e: KeyboardEvent): void {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')
      return;
    e.preventDefault();
    e.stopPropagation();
    const buttons = [...(e.currentTarget as HTMLElement).querySelectorAll('button:not(:disabled)')] as HTMLElement[];
    const i: number = buttons.indexOf(document.activeElement as HTMLElement);
    const next: number = (i + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length;
    buttons[next]?.focus();
  }
</script>

<div class='menu' onkeydown={keydown}>
  {#each items as item}
    <button disabled={!item.enabled} onclick={item.action}>{item.label}</button>
  {/each}
</div>

<style>
  .menu {
    display: flex;
    flex-direction: column;
    gap: 1.5vh;
    background: #111;
    border: 0.5vh solid #444;
    border-radius: 2vh;
    padding: 3vh 3vw;
    min-width: 40vw;
  }

  button {
    font: inherit;
    font-weight: 700;
    font-size: min(3.5vw, 6.5vh);
    text-transform: uppercase;
    padding: 1vh 2vw;
    border-radius: 1.5vh;
    border: 0.5vh solid transparent;
    background: #222;
    color: #fff;
    cursor: pointer;
  }

  button:focus {
    outline: none;
    border-color: #2fe07a;
    background: #0c4a2c;
  }

  button:disabled {
    opacity: 0.3;
    cursor: default;
  }
</style>

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang='ts'>
  import { KEY_BINDINGS } from '../input/keyboard.ts';
</script>

<div class='help'>
  <table>
    <tbody>
      {#each KEY_BINDINGS as b}
        <tr><th>{b.label}</th><td>{b.help}</td></tr>
      {/each}
    </tbody>
  </table>
  <div class='hint'>Any key or click to close</div>
</div>

<style>
  .help {
    background: #111;
    color: #fff;
    border: 0.5vh solid #444;
    border-radius: 2vh;
    padding: 3vh 3vw;
    font-size: min(2.2vw, 4vh);
  }

  table {
    border-collapse: collapse;
  }

  th {
    text-align: right;
    padding: 0.6vh 2vw 0.6vh 0;
    white-space: nowrap;
    color: #2fe07a;
  }

  td {
    text-align: left;
    padding: 0.6vh 0;
  }

  .hint {
    margin-top: 2vh;
    color: #777;
    font-size: 70%;
    text-align: center;
  }
</style>

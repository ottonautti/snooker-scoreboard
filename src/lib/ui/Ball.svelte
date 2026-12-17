<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- A snooker ball, by its value. Sized by the font size. -->
<script lang='ts'>
  interface Props {
    value: number;
  }

  let { value }: Props = $props();

  const COLORS: string[] = ['', '#e01020', '#ffd900', '#00a34a', '#8a4a1c', '#1560ff', '#ff8fc0', '#111111'];
</script>

<span class='ball' data-value={value} style='--color: {COLORS[value]}'></span>

<style>
  .ball {
    display: inline-block;
    width: 1em;
    height: 1em;
    border-radius: 50%;
    /* Light rim: green and black must stand out from the panel */
    border: max(1px, 0.012em) solid rgba(255, 255, 255, 0.7);
    box-sizing: border-box;
    background: radial-gradient(circle at 34% 28%, #fff 0 7%, color-mix(in srgb, var(--color) 70%, #fff) 16%, var(--color) 45%, color-mix(in srgb, var(--color) 60%, #000) 100%);
  }
</style>

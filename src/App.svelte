<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- SPDX-FileCopyrightText: 2022 Jani Nikula <jani@nikula.org> -->
<script lang='ts'>
  import { onMount } from 'svelte';
  import { Fullscreen } from './lib/Fullscreen.ts';
  import Dialog from './lib/Dialog.svelte';
  import Board from './lib/ui/Board.svelte';
  import Help from './lib/ui/Help.svelte';
  import Menu from './lib/ui/Menu.svelte';
  import type { MenuItem } from './lib/ui/Menu.svelte';
  import Setup from './lib/ui/Setup.svelte';
  import { Action } from './lib/input/actions.ts';
  import { attach_keyboard } from './lib/input/keyboard.ts';
  import { Controller } from './lib/shootout/Controller.ts';
  import type { View } from './lib/shootout/Controller.ts';
  import { load_settings, save_settings } from './lib/Settings.ts';
  import type { Settings } from './lib/Settings.ts';

  const saveprefix: string = 'shootout';

  const controller: Controller = new Controller(localStorage, `${saveprefix}-save`);
  const fullscreen: Fullscreen = new Fullscreen(document.documentElement, saveprefix);

  // Resume a frame in progress straight away, e.g. after a browser reload.
  const restored: boolean = controller.restore();

  let page: 'setup' | 'board' = $state(restored && controller.match.phase !== 'over' ? 'board' : 'setup');
  let can_go_back: boolean = $state(false);
  let settings: Settings = $state(load_settings(localStorage));
  let show_menu: boolean = $state(false);
  let show_help: boolean = $state(false);

  // The controller is plain TypeScript: bump rev on changes, tick now for the
  // clocks.
  let rev: number = $state(0);
  let now: number = $state(Date.now());

  const view: View = $derived.by(() => {
    rev;
    return controller.view(now);
  });

  function update(changed: boolean): void {
    if (changed)
      rev++;
    now = Date.now();
  }

  // All input ends up here. Returns true if the key was consumed.
  function on_action(action: Action, repeat: boolean = false): boolean {
    if (page !== 'board')
      return false;

    // Setting the frame clock, a pending foul and the question when resuming
    // take every key, including Esc. Holding an arrow runs the clock setting.
    if (controller.modal && !show_menu && !show_help) {
      if (!repeat || (controller.clock_editing && action !== Action.ENTER))
        update(controller.dispatch(action, Date.now()));
      return true;
    }

    if (show_help) {
      if (!repeat && action !== Action.SHOT_UP)
        show_help = false;
      return true;
    }

    // Let the menu handle its own navigation; Esc closes it natively.
    if (show_menu)
      return false;

    // Holding a key, e.g. Space for the shot: swallow the repeats. Unbound keys
    // keep their default behaviour.
    if (repeat)
      return action !== Action.OTHER;

    switch (action) {
    case Action.MENU:
      if (controller.dispatch(action, Date.now()))
        update(true);
      else
        show_menu = true;
      break;
    case Action.HELP:
      show_help = true;
      break;
    default:
      update(controller.dispatch(action, Date.now()));
      break;
    }

    return true;
  }

  function start_match(): void {
    settings.names = settings.names.map((n) => n.trim());
    save_settings(localStorage, settings);
    controller.new_match(settings.names, settings.breaker);
    // Note: Fullscreen can only be entered via user interaction
    fullscreen.load();
    update(true);
    page = 'board';
  }

  function goto_setup(): void {
    can_go_back = controller.match.phase !== 'over';
    page = 'setup';
  }

  const menu_items: MenuItem[] = $derived.by(() => {
    rev;
    return [
      { label: 'Continue', enabled: true, action: () => {} },
      { label: controller.clocks.paused ? 'Resume clocks' : 'Pause clocks',
        enabled: controller.clocks.can_pause() || controller.clocks.paused,
        action: () => update(controller.dispatch(Action.PAUSE, Date.now())) },
      { label: 'Set frame clock', enabled: controller.can_edit_clock(),
        action: () => update(controller.start_clock_edit(Date.now())) },
      { label: 'End frame now', enabled: controller.match.can_end_frame(),
        action: () => update(controller.end_frame_now(Date.now())) },
      { label: 'New match', enabled: true, action: goto_setup },
      { label: 'Full screen', enabled: true, action: () => fullscreen.toggle() },
      { label: 'Keys', enabled: true, action: () => show_help = true },
    ];
  });

  onMount(() => {
    const detach = attach_keyboard(window, on_action);
    const timer = setInterval(() => update(controller.tick(Date.now())), 100);

    return () => {
      detach();
      clearInterval(timer);
    };
  });
</script>

<main>
  {#if page === 'setup'}
    <Setup bind:settings onstart={start_match} oncancel={can_go_back ? () => page = 'board' : null} />
  {:else}
    <Board {view}
           ontapplayer={(pid) => update(controller.tap_player(pid, Date.now()))}
           onshotdown={() => on_action(Action.SHOT_DOWN)}
           onshotup={() => on_action(Action.SHOT_UP)} />

    <Dialog bind:show={show_menu}>
      <Menu items={menu_items} />
    </Dialog>

    <Dialog bind:show={show_help}>
      <Help />
    </Dialog>
  {/if}
</main>

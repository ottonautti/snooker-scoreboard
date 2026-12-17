// SPDX-License-Identifier: AGPL-3.0-or-later

import { Action } from './actions.ts';

// Key bindings, by KeyboardEvent.key. Space is special: it is a hold button.
export const KEY_BINDINGS: { keys: string[], label: string, action: Action, help: string }[] = [
  { keys: [' '], label: 'Space', action: Action.SHOT_DOWN, help: 'Hold while the shot is played; release to reset the shot clock (taps under 0.5 s are ignored)' },
  { keys: ['ArrowLeft', '1'], label: '\u2190 / 1', action: Action.LEFT, help: 'Left player to the table \u2014 tie: select left' },
  { keys: ['ArrowRight', '2'], label: '\u2192 / 2', action: Action.RIGHT, help: 'Right player to the table \u2014 tie: select right' },
  { keys: ['ArrowUp', '+'], label: '\u2191', action: Action.UP, help: 'Striker +1 (after a foul: select the other player first)' },
  { keys: ['ArrowDown', '-'], label: '\u2193', action: Action.DOWN, help: 'Striker \u22121' },
  { keys: ['Enter'], label: 'Enter', action: Action.ENTER, help: 'After time up: end frame \u2014 tie: confirm winner' },
  { keys: ['t', 'T'], label: 'T', action: Action.TIME_FOUL, help: 'Time foul: opponent to the table, +5, ball in hand' },
  { keys: ['z', 'Z'], label: 'Z', action: Action.UNDO, help: 'Undo' },
  { keys: ['y', 'Y'], label: 'Y', action: Action.REDO, help: 'Redo' },
  { keys: ['p', 'P'], label: 'P', action: Action.PAUSE, help: 'Pause / resume clocks' },
  { keys: ['Escape'], label: 'Esc', action: Action.MENU, help: 'Menu' },
  { keys: ['?', 'h', 'H'], label: '?', action: Action.HELP, help: 'This help' },
];

const keymap: Map<string, Action> = new Map();
for (const b of KEY_BINDINGS)
  for (const k of b.keys)
    keymap.set(k, b.action);

// Translate key events to actions. The handler returns true if it consumed the
// action; otherwise the key keeps its default behaviour (e.g. typing in a text
// field, navigating a menu). Returns a function to detach.
export function attach_keyboard(target: Window, handler: (action: Action) => boolean): () => void {
  function keydown(event: KeyboardEvent): void {
    const action = keymap.get(event.key);
    if (action === undefined || event.ctrlKey || event.altKey || event.metaKey)
      return;
    if (event.repeat) {
      // Holding a key, e.g. Space for the shot: swallow the repeats.
      if (handler(null))
        event.preventDefault();
      return;
    }
    if (handler(action))
      event.preventDefault();
  }

  function keyup(event: KeyboardEvent): void {
    if (event.key !== ' ')
      return;
    if (handler(Action.SHOT_UP))
      event.preventDefault();
  }

  target.addEventListener('keydown', keydown);
  target.addEventListener('keyup', keyup);

  return () => {
    target.removeEventListener('keydown', keydown);
    target.removeEventListener('keyup', keyup);
  };
}

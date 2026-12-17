// SPDX-License-Identifier: AGPL-3.0-or-later

import { Action, add_action } from './actions.ts';
import { MAX_ADD_POINTS } from '../shootout/rules.ts';

interface Binding {
  keys: string[];
  action: Action;
}

// Key bindings, by KeyboardEvent.key. Space is special: it is a hold button.
const BINDINGS: Binding[] = [
  { keys: [' '], action: Action.SHOT_DOWN },
  { keys: ['ArrowLeft'], action: Action.LEFT },
  { keys: ['ArrowRight'], action: Action.RIGHT },
  { keys: ['ArrowUp', '+'], action: Action.UP },
  { keys: ['ArrowDown', '-'], action: Action.DOWN },
  { keys: ['Enter'], action: Action.ENTER },
  { keys: ['t', 'T'], action: Action.TIME_FOUL },
  { keys: ['z', 'Z'], action: Action.UNDO },
  { keys: ['y', 'Y'], action: Action.REDO },
  { keys: ['p', 'P'], action: Action.PAUSE },
  { keys: ['Escape'], action: Action.MENU },
  { keys: ['?', 'h', 'H'], action: Action.HELP },
];

for (let n = 1; n <= MAX_ADD_POINTS; n++)
  BINDINGS.push({ keys: [`${n}`], action: add_action(n) });

// For the help screen.
export const KEY_HELP: { label: string, help: string }[] = [
  { label: 'Space', help: 'Hold while the shot is played; release to reset the shot clock and switch player (taps under 0.5 s are ignored)' },
  { label: '← / →', help: 'Left / right player to the table, e.g. back after a pot — before the break-off: who breaks — tie: select winner' },
  { label: '↑ / ↓', help: 'Striker +1 / −1' },
  { label: `1 – ${MAX_ADD_POINTS}`, help: 'Striker + that many points' },
  { label: 'T', help: 'Time foul: ↑ / ↓ adjust the penalty, any other key confirms, Esc cancels' },
  { label: 'Enter', help: 'After time up: end frame — tie: confirm winner' },
  { label: 'Z / Y', help: 'Undo / redo' },
  { label: 'P', help: 'Pause / resume clocks' },
  { label: 'Esc', help: 'Menu' },
  { label: '?', help: 'This help' },
];

const keymap: Map<string, Action> = new Map();
for (const b of BINDINGS)
  for (const k of b.keys)
    keymap.set(k, b.action);

// Keys that never count as "any other key".
function ignored(key: string): boolean {
  return ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'Fn', 'Dead', 'Unidentified'].includes(key)
    || /^F\d+$/.test(key);
}

// Translate key events to actions. The handler returns true if it consumed the
// action; otherwise the key keeps its default behaviour (e.g. typing in a text
// field, navigating a menu). Returns a function to detach.
export function attach_keyboard(target: Window, handler: (action: Action | null) => boolean): () => void {
  function keydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey || ignored(event.key))
      return;
    const action: Action = keymap.get(event.key) ?? Action.OTHER;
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

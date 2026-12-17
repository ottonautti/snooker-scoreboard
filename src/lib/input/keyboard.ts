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
  { keys: ['Backspace', '0'], action: Action.CLEAR },
  { keys: ['Enter'], action: Action.ENTER },
  { keys: ['t', 'T'], action: Action.TIME_FOUL },
  { keys: ['f', 'F'], action: Action.FOUL },
  { keys: ['z', 'Z'], action: Action.UNDO },
  { keys: ['y', 'Y'], action: Action.REDO },
  { keys: ['p', 'P'], action: Action.PAUSE },
  { keys: ['n', 'N'], action: Action.NO },
  { keys: ['c', 'C'], action: Action.SET_CLOCK },
  { keys: ['Escape'], action: Action.MENU },
  { keys: ['?', 'h', 'H'], action: Action.HELP },
];

for (let n = 1; n <= MAX_ADD_POINTS; n++)
  BINDINGS.push({ keys: [`${n}`], action: add_action(n) });

// For the key strip on the board (short) and the help screen.
export const KEY_HELP: { label: string, short: string, help: string }[] = [
  { label: 'Space', short: 'hold: shot, release: next player if no points', help: 'Hold while the shot is played; release to reset the shot clock and switch player, unless points were added (taps under 0.5 s are ignored)' },
  { label: '← / →', short: 'player', help: 'Left / right player to the table — before the break-off: who breaks — tie: select winner' },
  { label: '↑ / ↓', short: '±1', help: 'Striker +1 / −1' },
  { label: `1 – ${MAX_ADD_POINTS}`, short: 'add points', help: 'Striker + that many points; a second number before the shot clock resets replaces the first (one shot, one ball); 1 again cycles 1, 2, 3 reds' },
  { label: '⌫ / 0', short: 'clear ball', help: 'Take back the balls of the current shot, before the shot clock resets' },
  { label: 'F', short: 'foul', help: 'Foul on the last shot: clocks stop, ↑ / ↓ adjust the penalty, any other key confirms, Esc cancels' },
  { label: 'T', short: 'time foul', help: 'Time foul (starts by itself when the shot clock runs out): ↑ / ↓ adjust the penalty, any other key confirms, Esc cancels' },
  { label: 'Enter', short: 'end frame / confirm', help: 'After time up: end frame — tie: confirm winner' },
  { label: 'Z / Y', short: 'undo / redo', help: 'Undo / redo' },
  { label: 'P', short: 'pause', help: 'Pause / resume clocks; resuming asks whether to reset the shot clock (Y or Space / N)' },
  { label: 'C', short: 'set clock', help: 'Set the frame clock: ↑ / ↓ seconds, ← / → minutes, Enter applies, Esc cancels' },
  { label: 'Esc', short: 'menu', help: 'Menu — ball in hand: undo the foul' },
  { label: '?', short: 'help', help: 'This help' },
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
export function attach_keyboard(target: Window, handler: (action: Action, repeat: boolean) => boolean): () => void {
  function keydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey || ignored(event.key))
      return;
    const action: Action = keymap.get(event.key) ?? Action.OTHER;
    if (handler(action, event.repeat))
      event.preventDefault();
  }

  function keyup(event: KeyboardEvent): void {
    if (event.key !== ' ')
      return;
    if (handler(Action.SHOT_UP, false))
      event.preventDefault();
  }

  target.addEventListener('keydown', keydown);
  target.addEventListener('keyup', keyup);

  return () => {
    target.removeEventListener('keydown', keydown);
    target.removeEventListener('keyup', keyup);
  };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { Action } from '../input/actions.ts';
import { Controller, format_clock } from './Controller.ts';
import type { Store } from './Controller.ts';

const S = 1000;
const MIN = 60 * S;

class MemStore implements Store {
  data: Map<string, string> = new Map();
  getItem(k: string): string | null { return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { this.data.set(k, v); }
}

// Break-off by Ann at 0, table ready at 2 s, Ann stays at the table.
function started(store: Store = null): Controller {
  const c = new Controller(store);
  c.new_match(['Ann', 'Bob'], 0);
  c.dispatch(Action.SHOT_DOWN, 0);
  c.dispatch(Action.SHOT_UP, 2 * S);
  c.dispatch(Action.LEFT, 2 * S);
  return c;
}

function shot(c: Controller, at: number, held: number = 2 * S): void {
  c.dispatch(Action.SHOT_DOWN, at);
  c.dispatch(Action.SHOT_UP, at + held);
}

describe('Controller', () => {
  it('formats clocks rounding up', () => {
    expect(format_clock(10 * MIN)).toBe('10:00');
    expect(format_clock(59 * S + 1)).toBe('1:00');
    expect(format_clock(1)).toBe('0:01');
    expect(format_clock(0)).toBe('0:00');
  });

  it('break-off starts the frame; who breaks can be changed before it', () => {
    const c = new Controller();
    c.new_match(['Ann', 'Bob'], 0);
    expect(c.view(0).banner).toBe('Break-off');
    expect(c.dispatch(Action.UP, 0)).toBe(false);
    c.dispatch(Action.RIGHT, 0);
    expect(c.view(0).striker).toBe(1);
    c.dispatch(Action.SHOT_DOWN, 0);
    expect(c.view(0).shot_level).toBe('held');
    c.dispatch(Action.SHOT_UP, 3 * S);
    const v = c.view(3 * S);
    expect(v.phase).toBe('play');
    expect(v.striker).toBe(0);
    expect(v.shot_text).toBe('15');
    expect(v.frame_text).toBe('9:57');
  });

  it('accidental tap on the shot button is ignored', () => {
    const c = new Controller();
    c.new_match(['Ann', 'Bob'], 0);
    c.dispatch(Action.SHOT_DOWN, 0);
    c.dispatch(Action.SHOT_UP, 300);
    let v = c.view(5 * S);
    expect(v.phase).toBe('ready');
    expect(v.frame_text).toBe('10:00');

    shot(c, 10 * S);
    // Shot clock running; a tap 4 s later does not reset it.
    c.dispatch(Action.SHOT_DOWN, 16 * S);
    c.dispatch(Action.SHOT_UP, 16 * S + 499);
    v = c.view(17 * S);
    expect(v.shot_text).toBe('10');
    // A real hold does.
    shot(c, 18 * S, 500);
    expect(c.view(18 * S + 500).shot_text).toBe('15');
  });

  it('left/right select the striker, up/down adjust their score', () => {
    const c = started();
    c.dispatch(Action.UP, 3 * S);
    c.dispatch(Action.UP, 3 * S);
    c.dispatch(Action.DOWN, 3 * S);
    c.dispatch(Action.RIGHT, 4 * S);
    shot(c, 5 * S);
    c.dispatch(Action.RIGHT, 8 * S);
    c.dispatch(Action.UP, 8 * S);
    let v = c.view(8 * S);
    expect(v.scores).toEqual([1, 1]);
    expect(v.striker).toBe(1);
    expect(v.banner).toBe('');
    c.dispatch(Action.LEFT, 9 * S);
    expect(c.view(9 * S).striker).toBe(0);
  });

  it('foul: points for the incoming player, ball in hand until they play', () => {
    const c = started();
    shot(c, 3 * S);
    for (let i = 0; i < 4; i++)
      c.dispatch(Action.UP, 6 * S);
    let v = c.view(6 * S);
    expect(v.scores).toEqual([0, 4]);
    expect(v.banner).toBe('Ball in hand');
    shot(c, 9 * S);
    expect(c.view(12 * S).banner).toBe('');
  });

  it('resetting the shot clock toggles the striker, a tap does not', () => {
    const c = started();
    shot(c, 3 * S);
    expect(c.view(5 * S).striker).toBe(1);
    shot(c, 6 * S, 300);
    expect(c.view(7 * S).striker).toBe(1);
    shot(c, 8 * S);
    expect(c.view(10 * S).striker).toBe(0);
    c.dispatch(Action.UNDO, 11 * S);
    expect(c.view(11 * S).striker).toBe(1);
    expect(c.view(11 * S).shot_text).toBe('14');
  });

  it('pot: points during the hold or after switching back are not a foul', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.ADD_1, 4 * S);
    c.dispatch(Action.SHOT_UP, 5 * S);
    expect(c.view(5 * S).scores).toEqual([1, 0]);
    c.dispatch(Action.LEFT, 5 * S);
    c.dispatch(Action.ADD_7, 5 * S);
    expect(c.view(5 * S).scores).toEqual([8, 0]);
    expect(c.view(5 * S).banner).toBe('');
  });

  it('time foul gives ball in hand even if the opponent played the last shot', () => {
    const c = started();
    shot(c, 3 * S);                       // Ann misses, Bob to the table
    c.dispatch(Action.TIME_FOUL, 21 * S); // Bob runs out of time
    c.dispatch(Action.OTHER, 21 * S);
    const v = c.view(21 * S);
    expect(v.striker).toBe(0);
    expect(v.scores).toEqual([5, 0]);
    expect(v.banner).toBe('Ball in hand');
  });

  it('shot clock warn and expiry, time foul', () => {
    const c = started();
    expect(c.view(12 * S).shot_level).toBe('warn');
    const v = c.view(17 * S);
    expect(v.shot_level).toBe('expired');
    expect(v.banner).toBe('Time foul');
    c.dispatch(Action.TIME_FOUL, 18 * S);
    c.dispatch(Action.OTHER, 18 * S);
    const w = c.view(18 * S);
    expect(w.scores).toEqual([0, 5]);
    expect(w.striker).toBe(1);
    expect(w.banner).toBe('Ball in hand');
    expect(w.shot_text).toBe('15');
  });

  it('time foul: adjust the penalty, any key confirms, Esc cancels', () => {
    const c = started();
    c.dispatch(Action.UP, 3 * S);
    c.dispatch(Action.TIME_FOUL, 20 * S);
    let v = c.view(20 * S);
    expect(v.banner).toBe('Time foul +5');
    expect(v.scores).toEqual([1, 5]);
    expect(v.preview).toBe(1);
    expect(v.striker).toBe(0);
    c.dispatch(Action.DOWN, 20 * S);
    expect(c.view(20 * S).scores).toEqual([1, 5]);
    c.dispatch(Action.UP, 20 * S);
    c.dispatch(Action.UP, 20 * S);
    c.dispatch(Action.UP, 20 * S);
    expect(c.view(20 * S).banner).toBe('Time foul +7');
    // Esc cancels
    c.dispatch(Action.MENU, 21 * S);
    v = c.view(21 * S);
    expect(v.scores).toEqual([1, 0]);
    expect(v.preview).toBe(-1);
    expect(v.banner).toBe('Time foul');
    // Any key, even one with a meaning of its own, only confirms
    c.dispatch(Action.TIME_FOUL, 22 * S);
    c.dispatch(Action.UP, 22 * S);
    expect(c.dispatch(Action.ENTER, 22 * S)).toBe(true);
    v = c.view(22 * S);
    expect(v.scores).toEqual([1, 6]);
    expect(v.striker).toBe(1);
    expect(v.banner).toBe('Ball in hand');
    expect(v.shot_text).toBe('15');
    c.dispatch(Action.UNDO, 23 * S);
    expect(c.view(23 * S).scores).toEqual([1, 0]);
  });

  it('number keys add that many points to the striker in one step', () => {
    const c = started();
    c.dispatch(Action.ADD_1, 3 * S);
    c.dispatch(Action.ADD_7, 3 * S);
    expect(c.view(3 * S).scores).toEqual([8, 0]);
    c.dispatch(Action.UNDO, 3 * S);
    expect(c.view(3 * S).scores).toEqual([1, 0]);
    // After a foul: select the opponent and give the penalty
    c.dispatch(Action.RIGHT, 4 * S);
    c.dispatch(Action.ADD_4, 4 * S);
    expect(c.view(4 * S).banner).toBe('Ball in hand');
    expect(c.view(4 * S).scores).toEqual([1, 4]);
  });

  it('other keys do nothing outside a time foul', () => {
    const c = started();
    expect(c.dispatch(Action.OTHER, 3 * S)).toBe(false);
  });

  it('shot clock is 10 s after 5 minutes', () => {
    const c = started();
    shot(c, 5 * MIN);
    expect(c.view(5 * MIN + 2 * S).shot_text).toBe('10');
  });

  it('undo never rewinds the clocks', () => {
    const c = started();
    c.dispatch(Action.UP, 5 * S);
    shot(c, 6 * S);
    c.dispatch(Action.UNDO, 9 * S);   // change of striker
    c.dispatch(Action.UNDO, 9 * S);   // point
    const v = c.view(9 * S);
    expect(v.scores).toEqual([0, 0]);
    expect(v.shot_text).toBe('14');
    expect(v.frame_text).toBe('9:51');
    c.dispatch(Action.REDO, 9 * S);
    expect(c.view(9 * S).scores).toEqual([1, 0]);
  });

  it('time up: last shot counts, Enter ends the frame', () => {
    const c = started();
    expect(c.dispatch(Action.ENTER, 5 * S)).toBe(false);
    c.dispatch(Action.SHOT_DOWN, 10 * MIN - S);
    let v = c.view(10 * MIN);
    expect(v.time_up).toBe(true);
    expect(v.banner).toBe('Time up');
    expect(v.shot_level).toBe('hidden');
    c.dispatch(Action.SHOT_UP, 10 * MIN + S);
    expect(c.dispatch(Action.SHOT_DOWN, 10 * MIN + 2 * S)).toBe(false);
    expect(c.dispatch(Action.TIME_FOUL, 10 * MIN + 2 * S)).toBe(false);
    expect(c.view(10 * MIN + 2 * S).banner).toBe('Time up');
    c.dispatch(Action.UP, 10 * MIN + 3 * S);
    c.dispatch(Action.ENTER, 10 * MIN + 4 * S);
    v = c.view(10 * MIN + 4 * S);
    expect(v.phase).toBe('over');
    expect(v.winner).toBe(0);
    expect(v.banner).toBe('Ann wins');
  });

  it('tie: marker selects and confirms the blue ball winner', () => {
    const c = started();
    c.dispatch(Action.ENTER, 11 * MIN);
    expect(c.view(11 * MIN).phase).toBe('tie');
    expect(c.dispatch(Action.ENTER, 11 * MIN)).toBe(false);
    c.dispatch(Action.LEFT, 11 * MIN);
    c.dispatch(Action.RIGHT, 11 * MIN);
    expect(c.view(11 * MIN).selected).toBe(1);
    expect(c.view(11 * MIN).phase).toBe('tie');
    c.dispatch(Action.ENTER, 11 * MIN);
    const v = c.view(11 * MIN);
    expect(v.phase).toBe('over');
    expect(v.winner).toBe(1);
    expect(v.scores).toEqual([0, 0]);
    c.dispatch(Action.UNDO, 11 * MIN);
    expect(c.view(11 * MIN).phase).toBe('tie');
  });

  it('ending the frame early stops the clock, undo resumes it', () => {
    const c = started();
    c.dispatch(Action.UP, MIN);
    c.end_frame(2 * MIN);
    expect(c.view(5 * MIN).frame_text).toBe('8:00');
    c.dispatch(Action.UNDO, 5 * MIN);
    expect(c.view(6 * MIN).frame_text).toBe('7:00');
  });

  it('pause', () => {
    const c = started();
    c.dispatch(Action.PAUSE, 5 * S);
    expect(c.view(MIN).banner).toBe('Paused');
    expect(c.view(MIN).shot_text).toBe('12');
    expect(c.dispatch(Action.SHOT_DOWN, MIN)).toBe(false);
    c.dispatch(Action.PAUSE, MIN);
    expect(c.view(MIN + S).shot_text).toBe('11');
  });

  it('autosaves and restores', () => {
    const store = new MemStore();
    const c = started(store);
    c.dispatch(Action.UP, 4 * S);
    c.dispatch(Action.RIGHT, 4 * S);
    const r = new Controller(store);
    expect(r.restore()).toBe(true);
    const v = r.view(5 * S);
    expect(v.scores).toEqual([1, 0]);
    expect(v.striker).toBe(1);
    expect(v.shot_text).toBe('12');
    expect(r.can_undo()).toBe(true);
  });
});

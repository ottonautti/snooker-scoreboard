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

  it('foul: ball in hand until they play', () => {
    const c = started();
    shot(c, 3 * S);
    c.dispatch(Action.FOUL, 6 * S);
    expect(c.view(6 * S).foul_title).toBe('Foul');
    c.dispatch(Action.ENTER, 6 * S);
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

  it('points since the last release keep the player at the table', () => {
    const c = started();
    // During the hold
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.ADD_1, 4 * S);
    c.dispatch(Action.SHOT_UP, 5 * S);
    expect(c.view(5 * S).striker).toBe(0);
    expect(c.view(5 * S).shot_text).toBe('15');
    // Before it
    c.dispatch(Action.ADD_7, 6 * S);
    shot(c, 7 * S);
    expect(c.view(9 * S).striker).toBe(0);
    // A miss passes the turn, also after a corrected mistake
    c.dispatch(Action.SHOT_DOWN, 10 * S);
    c.dispatch(Action.UP, 11 * S);
    c.dispatch(Action.DOWN, 11 * S);
    c.dispatch(Action.SHOT_UP, 12 * S);
    expect(c.view(12 * S).striker).toBe(1);
    // After the release: for the highlighted player, who stays
    c.dispatch(Action.UP, 13 * S);
    expect(c.view(13 * S).scores).toEqual([8, 1]);
    expect(c.view(13 * S).striker).toBe(1);
    shot(c, 14 * S);
    expect(c.view(16 * S).striker).toBe(1);
  });

  it('forgotten points: select the player again, add them, release', () => {
    const c = started();
    shot(c, 3 * S);
    expect(c.view(5 * S).striker).toBe(1);
    c.dispatch(Action.LEFT, 6 * S);
    c.dispatch(Action.UP, 6 * S);
    shot(c, 7 * S);
    expect(c.view(9 * S).scores).toEqual([1, 0]);
    expect(c.view(9 * S).striker).toBe(0);

    // Points during a later hold instead
    const d = started();
    shot(d, 3 * S);
    d.dispatch(Action.LEFT, 6 * S);
    d.dispatch(Action.SHOT_DOWN, 7 * S);
    d.dispatch(Action.UP, 8 * S);
    d.dispatch(Action.SHOT_UP, 9 * S);
    expect(d.view(9 * S).scores).toEqual([1, 0]);
    expect(d.view(9 * S).striker).toBe(0);
  });

  it('a quick release with points entered is not an accidental tap', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.UP, 3 * S + 200);
    c.dispatch(Action.SHOT_UP, 3 * S + 400);
    const v = c.view(3 * S + 400);
    expect(v.scores).toEqual([1, 0]);
    expect(v.striker).toBe(0);
    expect(v.shot_text).toBe('15');
  });

  it('foul points do not keep the player at the table', () => {
    const c = started();
    c.dispatch(Action.FOUL, 3 * S);
    c.dispatch(Action.ENTER, 4 * S);
    expect(c.view(4 * S).striker).toBe(1);
    shot(c, 5 * S);
    expect(c.view(7 * S).striker).toBe(0);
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
    expect(v.foul_penalty).toBe(5);
    expect(v.shot_text).toBe('0');
    expect(v.scores).toEqual([1, 0]);
    expect(v.preview).toBe(1);
    expect(v.striker).toBe(0);
    c.dispatch(Action.DOWN, 20 * S);
    expect(c.view(20 * S).foul_penalty).toBe(5);
    c.dispatch(Action.UP, 20 * S);
    c.dispatch(Action.UP, 20 * S);
    c.dispatch(Action.UP, 20 * S);
    expect(c.view(20 * S).foul_penalty).toBe(7);
    // Esc cancels
    c.dispatch(Action.MENU, 21 * S);
    v = c.view(21 * S);
    expect(v.scores).toEqual([1, 0]);
    expect(v.preview).toBe(-1);
    expect(v.foul_penalty).toBe(0);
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

  it('time foul starts by itself when the shot clock runs out', () => {
    const c = started();
    expect(c.tick(17 * S - 1)).toBe(false);
    expect(c.tick(17 * S)).toBe(true);
    expect(c.view(17 * S).scores).toEqual([0, 0]);
    expect(c.view(17 * S).foul_penalty).toBe(5);
    expect(c.view(17 * S).preview).toBe(1);
    // A late press of the shot button does not confirm it
    c.dispatch(Action.SHOT_DOWN, 17 * S + 200);
    c.dispatch(Action.UP, 17 * S + 300);
    expect(c.view(17 * S + 300).foul_penalty).toBe(5);
    expect(c.view(17 * S + 300).striker).toBe(0);
    c.dispatch(Action.ENTER, 18 * S);
    const v = c.view(18 * S);
    expect(v.scores).toEqual([0, 5]);
    expect(v.striker).toBe(1);
    expect(v.foul_penalty).toBe(0);
    expect(v.shot_text).toBe('15');
  });

  it('a cancelled time foul does not start again until the next shot clock', () => {
    const c = started();
    c.tick(17 * S);
    c.dispatch(Action.MENU, 17 * S + 100);
    expect(c.tick(18 * S)).toBe(false);
    expect(c.view(18 * S).scores).toEqual([0, 0]);
    shot(c, 19 * S);
    expect(c.tick(36 * S)).toBe(true);
  });

  it('a time foul stops both clocks until confirmed', () => {
    const c = started();
    shot(c, 10 * MIN - 13 * S);          // 10 s shot clock ends at 9:59
    expect(c.tick(10 * MIN - S)).toBe(true);
    c.dispatch(Action.ENTER, 10 * MIN + S);
    const v = c.view(10 * MIN + S);
    expect(v.scores).toEqual([5, 0]);
    expect(v.phase).toBe('play');
    expect(v.frame_text).toBe('0:01');
    expect(v.shot_text).toBe('10');
    expect(v.banner).toBe('Ball in hand');
  });

  it('a foul stops both clocks until confirmed, then a full shot clock', () => {
    const c = started();
    shot(c, 3 * S);                       // table ready at 5 s, Bob to the table
    c.dispatch(Action.FOUL, 7 * S);
    c.dispatch(Action.UP, 8 * S);
    c.dispatch(Action.UP, 8 * S);
    let v = c.view(MIN);
    expect(v.scores).toEqual([0, 0]);
    expect(v.foul_penalty).toBe(6);
    expect(v.preview).toBe(1);
    expect(v.frame_text).toBe('9:53');
    expect(v.shot_text).toBe('13');
    expect(v.paused).toBe(false);
    c.dispatch(Action.UP, MIN);
    c.dispatch(Action.UP, MIN);
    c.dispatch(Action.ENTER, MIN);
    v = c.view(MIN + 2 * S);
    expect(v.scores).toEqual([0, 7]);
    expect(v.striker).toBe(1);
    expect(v.frame_text).toBe('9:51');
    expect(v.shot_text).toBe('13');
    expect(v.banner).toBe('Ball in hand');
    // Further points correct the score, without another foul
    c.dispatch(Action.DOWN, MIN + 2 * S);
    c.dispatch(Action.UP, MIN + 2 * S);
    expect(c.view(MIN + 2 * S).foul_title).toBe('');
    expect(c.view(MIN + 2 * S).scores).toEqual([0, 7]);
  });

  it('F while the shot button is held', () => {
    for (const release_first of [true, false]) {
      const c = started();
      c.dispatch(Action.SHOT_DOWN, 3 * S);
      c.dispatch(Action.FOUL, 5 * S);
      if (release_first)
        c.dispatch(Action.SHOT_UP, 6 * S);
      expect(c.view(MIN).scores).toEqual([0, 0]);
      expect(c.view(MIN).foul_penalty).toBe(4);
      c.dispatch(Action.ENTER, MIN);
      if (!release_first)
        c.dispatch(Action.SHOT_UP, MIN);
      const v = c.view(MIN);
      expect(v.striker).toBe(1);
      expect(v.scores).toEqual([0, 4]);
      expect(v.frame_text).toBe('9:55');
      expect(v.shot_text).toBe('15');
      expect(v.banner).toBe('Ball in hand');
    }
  });

  it('a cancelled foul carries on as if it was not entered', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.FOUL, 5 * S);
    c.dispatch(Action.SHOT_UP, 6 * S);
    c.dispatch(Action.MENU, 10 * S);
    const v = c.view(11 * S);
    expect(v.scores).toEqual([0, 0]);
    expect(v.striker).toBe(1);
    expect(v.frame_text).toBe('9:54');
    expect(v.shot_text).toBe('14');
  });

  it('a foul on the last shot after time up still counts', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 10 * MIN - S);
    c.dispatch(Action.SHOT_UP, 10 * MIN + S);
    c.dispatch(Action.FOUL, 10 * MIN + 2 * S);
    c.dispatch(Action.OTHER, 10 * MIN + 3 * S);
    expect(c.view(10 * MIN + 3 * S).banner).toBe('Time up');
    c.dispatch(Action.ENTER, 10 * MIN + 4 * S);
    expect(c.view(10 * MIN + 4 * S).winner).toBe(1);
  });

  it('frame clock override: both clocks stop, Enter applies and resumes', () => {
    const c = started();
    c.dispatch(Action.SET_CLOCK, 7 * S);
    expect(c.view(MIN).frame_text).toBe('9:53');
    expect(c.view(MIN).shot_text).toBe('10');
    c.dispatch(Action.LEFT, MIN);
    c.dispatch(Action.LEFT, MIN);
    c.dispatch(Action.UP, MIN);
    c.dispatch(Action.PAUSE, MIN);        // ignored
    expect(c.view(MIN).frame_text).toBe('7:54');
    c.dispatch(Action.ENTER, MIN);
    const v = c.view(MIN + 4 * S);
    expect(v.frame_text).toBe('7:50');
    expect(v.shot_text).toBe('6');
    expect(v.striker).toBe(0);
    expect(v.scores).toEqual([0, 0]);
  });

  it('frame clock override: cancel, limits, and before the break-off', () => {
    const c = started();
    c.dispatch(Action.SET_CLOCK, 7 * S);
    c.dispatch(Action.RIGHT, 8 * S);
    expect(c.view(8 * S).frame_text).toBe('10:00');
    c.dispatch(Action.MENU, 9 * S);
    expect(c.view(10 * S).frame_text).toBe('9:52');

    const d = new Controller();
    d.new_match(['Ann', 'Bob'], 0);
    d.dispatch(Action.SET_CLOCK, 0);
    d.dispatch(Action.LEFT, 0);
    d.dispatch(Action.ENTER, 0);
    expect(d.view(MIN).frame_text).toBe('9:00');
    shot(d, MIN);
    expect(d.view(MIN + 2 * S).frame_text).toBe('8:58');
  });

  it('frame clock override: more time after time up, stays paused if paused', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 9 * MIN);
    c.dispatch(Action.SHOT_UP, 11 * MIN);
    c.dispatch(Action.SET_CLOCK, 11 * MIN);
    c.dispatch(Action.RIGHT, 11 * MIN);
    c.dispatch(Action.ENTER, 11 * MIN);
    expect(c.view(11 * MIN).time_up).toBe(false);
    shot(c, 11 * MIN);
    expect(c.view(11 * MIN + 2 * S).shot_text).toBe('10');
    c.dispatch(Action.PAUSE, 11 * MIN + 2 * S);
    c.dispatch(Action.SET_CLOCK, 11 * MIN + 3 * S);
    c.dispatch(Action.ENTER, 11 * MIN + 3 * S);
    expect(c.view(12 * MIN).banner).toBe('Paused');
    expect(c.view(12 * MIN).frame_text).toBe('0:58');
  });

  it('number keys add that many points to the striker in one step', () => {
    const c = started();
    c.dispatch(Action.ADD_7, 3 * S);
    expect(c.view(3 * S).scores).toEqual([7, 0]);
    c.dispatch(Action.UNDO, 3 * S);
    expect(c.view(3 * S).scores).toEqual([0, 0]);
  });

  it('points for a player selected by hand are theirs and never a foul', () => {
    const c = started();
    c.dispatch(Action.RIGHT, 4 * S);      // Ann shot, Bob selected by hand
    c.dispatch(Action.UP, 4 * S);
    c.dispatch(Action.ADD_4, 4 * S);
    let v = c.view(4 * S);
    expect(v.scores).toEqual([0, 5]);
    expect(v.striker).toBe(1);
    expect(v.foul_title).toBe('');
    expect(v.banner).toBe('');

    // Also if the turn had already passed to them
    const d = started();
    shot(d, 3 * S);
    d.dispatch(Action.RIGHT, 6 * S);
    d.dispatch(Action.UP, 6 * S);
    v = d.view(6 * S);
    expect(v.scores).toEqual([0, 1]);
    expect(v.striker).toBe(1);
    expect(v.foul_title).toBe('');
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
    c.dispatch(Action.NO, MIN);
    expect(c.view(MIN + S).shot_text).toBe('11');
  });

  it('coming out of pause asks whether to reset the shot clock', () => {
    const c = started();
    c.dispatch(Action.PAUSE, 5 * S);
    c.dispatch(Action.PAUSE, MIN);
    expect(c.view(2 * MIN).banner).toBe('Reset shot clock?');
    expect(c.view(2 * MIN).shot_text).toBe('12');
    expect(c.view(2 * MIN).frame_text).toBe('9:55');
    c.dispatch(Action.UP, 2 * MIN);       // ignored
    // Esc stays paused
    c.dispatch(Action.MENU, 2 * MIN);
    expect(c.view(2 * MIN).banner).toBe('Paused');
    c.dispatch(Action.PAUSE, 2 * MIN);
    c.dispatch(Action.REDO, 2 * MIN);     // Y
    const v = c.view(2 * MIN + S);
    expect(v.shot_text).toBe('14');
    expect(v.frame_text).toBe('9:54');
    expect(v.striker).toBe(0);
    expect(v.scores).toEqual([0, 0]);
  });

  it('Space resets the shot clock when resuming, without playing a shot', () => {
    const c = started();
    c.dispatch(Action.PAUSE, 5 * S);
    c.dispatch(Action.PAUSE, MIN);
    c.dispatch(Action.ENTER, MIN);        // ignored
    expect(c.view(MIN).banner).toBe('Reset shot clock?');
    c.dispatch(Action.SHOT_DOWN, MIN);
    c.dispatch(Action.SHOT_UP, MIN + S);
    const v = c.view(MIN + S);
    expect(v.shot_text).toBe('14');
    expect(v.striker).toBe(0);
  });

  it('Esc undoes a confirmed foul while ball in hand shows', () => {
    const c = started();
    expect(c.dispatch(Action.MENU, 3 * S)).toBe(false);
    c.dispatch(Action.UP, 3 * S);
    c.dispatch(Action.FOUL, 4 * S);
    c.dispatch(Action.OTHER, 5 * S);
    c.dispatch(Action.UP, 6 * S);         // correction
    expect(c.view(6 * S).scores).toEqual([1, 5]);
    expect(c.dispatch(Action.MENU, 7 * S)).toBe(true);
    const v = c.view(7 * S);
    expect(v.scores).toEqual([1, 0]);
    expect(v.striker).toBe(0);
    expect(v.banner).toBe('');
    expect(c.dispatch(Action.MENU, 7 * S)).toBe(false);
  });

  it('potted balls move to the history when the shot clock is reset', () => {
    const c = started();
    const rows = (pid: number) => c.view(MIN).history[pid].map((r) => r.balls);
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.ADD_1, 4 * S);
    expect(c.view(4 * S).shot_balls.balls).toEqual([1]);
    expect(rows(0)).toEqual([]);
    c.dispatch(Action.SHOT_UP, 5 * S);
    expect(c.view(5 * S).shot_balls).toEqual({ first: 1, balls: [] });
    expect(rows(0)).toEqual([[1]]);
    // One by one: steps the value
    for (let i = 0; i < 5; i++)
      c.dispatch(Action.UP, 6 * S);
    c.dispatch(Action.DOWN, 6 * S);
    expect(c.view(6 * S).shot_balls.balls).toEqual([4]);
    shot(c, 7 * S);
    expect(rows(0)).toEqual([[1, 4]]);
    // Counting down afterwards corrects the history
    c.dispatch(Action.DOWN, 9 * S);
    expect(rows(0)).toEqual([[1, 3]]);
    expect(c.view(9 * S).scores).toEqual([4, 0]);
    c.dispatch(Action.UNDO, 9 * S);
    expect(rows(0)).toEqual([[1, 4]]);
  });

  it('ball history: one row per visit with pots, latest four, newest first', () => {
    const c = started();
    let t = 3 * S;
    const visit = (...balls: Action[]) => {
      for (const b of balls) {
        c.dispatch(Action.SHOT_DOWN, t);
        c.dispatch(b, t + S);
        c.dispatch(Action.SHOT_UP, t + 2 * S);
        t += 3 * S;
      }
      shot(c, t);                         // miss
      t += 3 * S;
    };
    visit(Action.ADD_1, Action.ADD_7);
    visit(Action.ADD_1);
    visit(Action.ADD_2);
    visit();                              // no row
    visit(Action.ADD_3);
    visit();
    visit(Action.ADD_4);
    visit();
    visit(Action.ADD_5);
    const v = c.view(t);
    expect(v.history[0].map((r) => r.balls)).toEqual([[5], [4], [3], [2]]);
    expect(v.history[0].map((r) => r.first)).toEqual([5, 4, 3, 2]);
    expect(v.history[1].map((r) => r.balls)).toEqual([[1]]);
  });

  it('ball history: going back for forgotten points continues the visit', () => {
    const c = started();
    c.dispatch(Action.ADD_1, 3 * S);
    shot(c, 4 * S);
    shot(c, 7 * S);                       // points forgotten, turn passed
    c.dispatch(Action.LEFT, 10 * S);
    c.dispatch(Action.ADD_7, 10 * S);
    shot(c, 11 * S);
    expect(c.view(13 * S).history[0].map((r) => r.balls)).toEqual([[1, 7]]);
    // A foul ends the visit and keeps the balls
    c.dispatch(Action.ADD_1, 14 * S);
    c.dispatch(Action.FOUL, 14 * S);
    c.dispatch(Action.OTHER, 15 * S);
    expect(c.view(15 * S).history[0].map((r) => r.balls)).toEqual([[1, 7, 1]]);
    expect(c.view(15 * S).history[1]).toEqual([]);
  });

  it('one shot clock, one ball: a number replaces the previous one', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.ADD_1, 4 * S);
    c.dispatch(Action.ADD_7, 4 * S);      // fat finger: meant black
    expect(c.view(4 * S).scores).toEqual([7, 0]);
    expect(c.view(4 * S).shot_balls.balls).toEqual([7]);
    c.dispatch(Action.ADD_6, 4 * S);
    expect(c.view(4 * S).scores).toEqual([6, 0]);
    c.dispatch(Action.UNDO, 4 * S);       // back to before the pot
    expect(c.view(4 * S).scores).toEqual([0, 0]);
    c.dispatch(Action.ADD_1, 4 * S);
    c.dispatch(Action.UP, 4 * S);         // anything in between: adds
    c.dispatch(Action.ADD_1, 4 * S);
    expect(c.view(4 * S).scores).toEqual([3, 0]);
    c.dispatch(Action.SHOT_UP, 5 * S);
    // Next shot clock: adds to the previous pot
    c.dispatch(Action.ADD_7, 6 * S);
    expect(c.view(6 * S).scores).toEqual([10, 0]);
    // Space not held: still the same shot clock, replaces
    c.dispatch(Action.ADD_5, 6 * S);
    expect(c.view(6 * S).scores).toEqual([8, 0]);
    // The strike that follows makes a new ball
    c.dispatch(Action.SHOT_DOWN, 7 * S);
    c.dispatch(Action.ADD_4, 8 * S);
    expect(c.view(8 * S).scores).toEqual([12, 0]);
    expect(c.view(8 * S).shot_balls.balls).toEqual([5, 4]);
    // Reds: 1 again cycles 1, 2, 3 reds
    c.dispatch(Action.ADD_1, 8 * S);
    expect(c.view(8 * S).scores).toEqual([9, 0]);
    c.dispatch(Action.ADD_1, 8 * S);
    expect(c.view(8 * S).scores).toEqual([10, 0]);
    expect(c.view(8 * S).shot_balls.balls).toEqual([5, 1, 1]);
    c.dispatch(Action.ADD_1, 8 * S);
    expect(c.view(8 * S).shot_balls.balls).toEqual([5, 1, 1, 1]);
    c.dispatch(Action.ADD_1, 8 * S);
    expect(c.view(8 * S).shot_balls.balls).toEqual([5, 1]);
    c.dispatch(Action.ADD_1, 8 * S);
    c.dispatch(Action.ADD_4, 8 * S);      // a color replaces the reds
    expect(c.view(8 * S).scores).toEqual([12, 0]);
    c.dispatch(Action.ADD_1, 8 * S);      // and back to one red
    expect(c.view(8 * S).scores).toEqual([9, 0]);
    c.dispatch(Action.ADD_1, 8 * S);
    c.dispatch(Action.UNDO, 8 * S);       // the whole entry
    expect(c.view(8 * S).scores).toEqual([8, 0]);
    c.dispatch(Action.REDO, 8 * S);
    c.dispatch(Action.ADD_4, 8 * S);
    // An accidental tap does not reset the shot clock
    c.dispatch(Action.SHOT_UP, 9 * S);
    c.dispatch(Action.ADD_1, 10 * S);
    c.dispatch(Action.SHOT_DOWN, 11 * S);
    c.dispatch(Action.SHOT_UP, 11 * S + 100);
    c.dispatch(Action.ADD_2, 12 * S);
    expect(c.view(12 * S).scores).toEqual([14, 0]);
  });

  it('review: a number never replaces a change made after its entry', () => {
    const c = started();
    c.dispatch(Action.ADD_4, 3 * S);
    c.dispatch(Action.UNDO, 3 * S);
    c.dispatch(Action.UP, 3 * S);         // lands where the 4 was
    c.dispatch(Action.ADD_5, 3 * S);
    expect(c.view(3 * S).scores).toEqual([6, 0]);
    // Nor after a change of player, and the red count starts again
    const d = started();
    d.dispatch(Action.ADD_1, 3 * S);
    d.dispatch(Action.ADD_1, 3 * S);      // 2 reds
    d.dispatch(Action.UNDO, 3 * S);
    d.dispatch(Action.RIGHT, 3 * S);
    d.dispatch(Action.ADD_1, 3 * S);
    expect(d.view(3 * S).scores).toEqual([0, 1]);
    expect(d.view(3 * S).striker).toBe(1);
  });

  it('review: a new strike makes a new ball', () => {
    const c = started();
    shot(c, 3 * S);
    c.dispatch(Action.LEFT, 6 * S);
    c.dispatch(Action.ADD_3, 6 * S);      // late entry while the clock counts
    c.dispatch(Action.SHOT_DOWN, 7 * S);
    c.dispatch(Action.ADD_6, 8 * S);
    expect(c.view(8 * S).scores).toEqual([9, 0]);
  });

  it('review: a correction of the history does not hide the next pot', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.ADD_5, 4 * S);
    c.dispatch(Action.SHOT_UP, 5 * S);
    c.dispatch(Action.DOWN, 6 * S);       // it was a 4
    c.dispatch(Action.SHOT_DOWN, 7 * S);
    c.dispatch(Action.ADD_1, 8 * S);
    c.dispatch(Action.SHOT_UP, 9 * S);
    const v = c.view(9 * S);
    expect(v.scores).toEqual([5, 0]);
    expect(v.striker).toBe(0);
    expect(v.history[0].map((r) => r.balls)).toEqual([[4, 1]]);
  });

  it('review: up after a correction of the history continues it', () => {
    const c = started();
    shot(c, 3 * S);
    c.dispatch(Action.LEFT, 6 * S);
    c.dispatch(Action.ADD_7, 6 * S);
    shot(c, 7 * S);
    c.dispatch(Action.DOWN, 10 * S);      // by mistake
    c.dispatch(Action.UP, 10 * S);
    let v = c.view(10 * S);
    expect(v.scores).toEqual([7, 0]);
    expect(v.history[0].map((r) => r.balls)).toEqual([[7]]);
    expect(v.shot_balls.balls).toEqual([]);
    // Otherwise up is a new ball
    shot(c, 11 * S);
    c.dispatch(Action.UP, 14 * S);
    v = c.view(14 * S);
    expect(v.shot_balls.balls).toEqual([1]);
    expect(v.history[0].map((r) => r.balls)).toEqual([[7]]);
  });

  it('Backspace / 0 takes back the balls of the current shot', () => {
    const c = started();
    expect(c.dispatch(Action.CLEAR, 3 * S)).toBe(false);
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.ADD_1, 4 * S);
    c.dispatch(Action.ADD_1, 4 * S);      // 2 reds
    expect(c.dispatch(Action.CLEAR, 4 * S)).toBe(true);
    let v = c.view(4 * S);
    expect(v.scores).toEqual([0, 0]);
    expect(v.shot_balls.balls).toEqual([]);
    c.dispatch(Action.ADD_1, 4 * S);      // one red again, not three
    expect(c.view(4 * S).scores).toEqual([1, 0]);
    c.dispatch(Action.CLEAR, 4 * S);
    c.dispatch(Action.SHOT_UP, 5 * S);    // nothing scored: turn passes
    expect(c.view(5 * S).striker).toBe(1);
    c.dispatch(Action.UNDO, 5 * S);       // the change of player
    c.dispatch(Action.UNDO, 5 * S);       // the clear
    expect(c.view(5 * S).scores).toEqual([1, 0]);
    // Balls already in the history stay
    const d = started();
    d.dispatch(Action.ADD_4, 3 * S);
    shot(d, 4 * S);
    expect(d.dispatch(Action.CLEAR, 7 * S)).toBe(false);
    expect(d.view(7 * S).scores).toEqual([4, 0]);
  });

  it('a click never touches the clocks', () => {
    const c = started();
    c.dispatch(Action.FOUL, 3 * S);
    expect(c.tap_player(0, 4 * S)).toBe(false);
    expect(c.view(4 * S).foul_title).not.toBe('');
    expect(c.view(9 * S).frame_text).toBe(c.view(4 * S).frame_text);
    c.dispatch(Action.MENU, 9 * S);
    expect(c.tap_player(1, 10 * S)).toBe(true);
    expect(c.view(10 * S).striker).toBe(1);
  });

  it('no question when no shot clock is running', () => {
    const c = started();
    c.dispatch(Action.SHOT_DOWN, 3 * S);
    c.dispatch(Action.PAUSE, 4 * S);
    c.dispatch(Action.PAUSE, 5 * S);
    expect(c.view(5 * S).paused).toBe(false);
    expect(c.view(5 * S).banner).toBe('');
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

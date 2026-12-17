// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { Clocks } from './Clocks.ts';

const S = 1000;
const MIN = 60 * S;

describe('Clocks', () => {
  it('frame clock starts with the break-off', () => {
    const c = new Clocks();
    expect(c.frame_remaining(0)).toBe(10 * MIN);
    expect(c.frame_remaining(5 * S)).toBe(10 * MIN);
    c.shot_press(5 * S);
    expect(c.frame_remaining(65 * S)).toBe(9 * MIN);
  });

  it('shot clock hidden while held, counts after release', () => {
    const c = new Clocks();
    c.shot_press(0);
    expect(c.shot_state).toBe('in_play');
    expect(c.shot_remaining(3 * S)).toBeNull();
    c.shot_release(4 * S);
    expect(c.shot_remaining(4 * S)).toBe(15 * S);
    expect(c.shot_remaining(10 * S)).toBe(9 * S);
    expect(c.shot_remaining(20 * S)).toBe(-1 * S);
  });

  it('shot clock is 10 s in the second half', () => {
    const c = new Clocks();
    c.shot_press(0);
    c.shot_release(5 * MIN - 1);
    expect(c.shot_limit).toBe(15 * S);
    c.shot_press(5 * MIN + 2 * S);
    c.shot_release(5 * MIN + 3 * S);
    expect(c.shot_limit).toBe(10 * S);
  });

  it('time up: no new shot clock, no new shots', () => {
    const c = new Clocks();
    c.shot_press(0);
    c.shot_release(1 * S);
    c.shot_press(10 * MIN - S);   // shot played before the hooter counts
    expect(c.is_time_up(10 * MIN)).toBe(true);
    c.shot_release(10 * MIN + 5 * S);
    expect(c.shot_state).toBe('idle');
    expect(c.can_shot_press()).toBe(true);
    expect(c.frame_remaining(11 * MIN)).toBe(0);
  });

  it('pause freezes both clocks', () => {
    const c = new Clocks();
    c.shot_press(0);
    c.shot_release(0);
    c.toggle_pause(5 * S);
    expect(c.can_shot_press()).toBe(false);
    expect(c.shot_remaining(60 * S)).toBe(10 * S);
    expect(c.frame_remaining(60 * S)).toBe(10 * MIN - 5 * S);
    c.toggle_pause(60 * S);
    expect(c.shot_remaining(62 * S)).toBe(8 * S);
    expect(c.frame_remaining(62 * S)).toBe(10 * MIN - 7 * S);
  });

  it('finish stops the frame clock, unfinish resumes it', () => {
    const c = new Clocks();
    c.shot_press(0);
    c.finish(MIN);
    expect(c.frame_remaining(3 * MIN)).toBe(9 * MIN);
    expect(c.can_shot_press()).toBe(false);
    c.unfinish(3 * MIN);
    expect(c.frame_remaining(4 * MIN)).toBe(8 * MIN);
  });

  it('round-trips through JSON', () => {
    const c = new Clocks();
    c.shot_press(0);
    c.shot_release(2 * S);
    const r = Clocks.from_json(JSON.parse(JSON.stringify(c)));
    expect(r.frame_remaining(10 * S)).toBe(c.frame_remaining(10 * S));
    expect(r.shot_remaining(10 * S)).toBe(7 * S);
  });
});

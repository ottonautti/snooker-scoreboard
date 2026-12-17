// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { Match } from './Match.ts';

function playing(breaker: number = 0): Match {
  const m = new Match(['Ann', 'Bob'], breaker);
  m.start();
  m.shot_played();
  return m;
}

describe('Match', () => {
  it('starts with the breaker at the table', () => {
    const m = new Match(['Ann', 'Bob'], 1);
    expect(m.phase).toBe('ready');
    expect(m.striker).toBe(1);
    expect(m.can_add(1)).toBe(false);
    m.start();
    expect(m.phase).toBe('play');
  });

  it('selecting the striker before the break-off changes the breaker', () => {
    const m = new Match(['Ann', 'Bob'], 0);
    m.set_striker(1);
    expect(m.breaker).toBe(1);
    expect(m.can_set_striker(1)).toBe(false);
  });

  it('adds points to the striker one at a time and never below zero', () => {
    const m = playing();
    m.add(1);
    m.add(1);
    expect(m.scores).toEqual([2, 0]);
    m.set_striker(1);
    expect(m.can_add(-1)).toBe(false);
    m.set_striker(0);
    m.add(-1);
    expect(m.scores).toEqual([1, 0]);
    expect(m.breaker).toBe(0);
  });

  it('points before the first shot of the turn are a foul: ball in hand', () => {
    const m = playing();
    m.set_striker(1);
    for (let i = 0; i < 4; i++)
      m.add(1);
    expect(m.ball_in_hand).toBe(true);
    m.shot_played();
    expect(m.ball_in_hand).toBe(false);
    m.add(1);
    expect(m.ball_in_hand).toBe(false);
    expect(m.scores).toEqual([0, 5]);
  });

  it('no ball in hand on a plain change of striker or a corrected mistake', () => {
    const m = playing();
    m.set_striker(1);
    expect(m.ball_in_hand).toBe(false);
    m.add(1);
    m.add(-1);
    expect(m.ball_in_hand).toBe(false);
  });

  it('time foul: opponent to the table with 5 and ball in hand', () => {
    const m = playing();
    m.time_foul();
    expect(m.scores).toEqual([0, 5]);
    expect(m.striker).toBe(1);
    expect(m.ball_in_hand).toBe(true);
  });

  it('time foul with a higher ball on', () => {
    const m = playing();
    m.time_foul(7);
    expect(m.scores).toEqual([0, 7]);
  });

  it('end of frame awards the leader', () => {
    const m = playing();
    m.set_striker(1);
    m.add(1);
    m.end_frame();
    expect(m.phase).toBe('over');
    expect(m.winner).toBe(1);
    expect(m.can_set_striker(0)).toBe(false);
  });

  it('level scores go to the blue ball, marker enters the winner', () => {
    const m = playing();
    m.end_frame();
    expect(m.phase).toBe('tie');
    expect(m.can_add(1)).toBe(false);
    m.set_winner(0);
    expect(m.phase).toBe('over');
    expect(m.winner).toBe(0);
  });

  it('clones deeply', () => {
    const m = playing();
    const c = m.clone();
    c.add(1);
    expect(m.scores).toEqual([0, 0]);
    expect(c).toBeInstanceOf(Match);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// Score and turn state of a single shoot-out frame.
//
// Pure data and transitions, no clocks. Score and striker changes are
// undoable: the controller keeps a stack of Match snapshots.
//
//   ready --start()--> play --end_frame()--> over
//                        |                    ^
//                        +--(level)--> tie ---+ set_winner()
//
// Balls are not tracked: the marker is also the referee, respots the balls and
// enters the points one at a time for the selected striker.
//
// Points always go to the striker. Resetting the shot clock passes the turn,
// unless the striker scored since the previous reset.
//
// A foul brings the other player to the table with the penalty and ball in
// hand.

import { MAX_ADD_POINTS } from './rules.ts';

export type Phase = 'ready' | 'play' | 'tie' | 'over';

export class Match {
  names: string[] = ['', ''];
  scores: number[] = [0, 0];
  breaker: number = 0;
  striker: number = 0;
  phase: Phase = 'ready';
  // Who played the last shot, -1 before the break-off.
  last_shooter: number = -1;
  // Net points the striker scored since the shot clock was last reset.
  shot_points: number = 0;
  // Balls potted with the last shot, by value, for display. Kept until the
  // shot after the next reset of the shot clock.
  balls: number[] = [];
  balls_done: boolean = false;
  // Striker has ball in hand after a foul, until they play.
  ball_in_hand: boolean = false;
  winner: number = -1;

  constructor(names: string[] = ['', ''], breaker: number = 0) {
    this.names = [...names];
    this.breaker = breaker;
    this.striker = breaker;
  }

  static from_json(source: object): Match {
    const m = new Match();
    Object.assign(m, source);
    m.names = [...m.names];
    m.scores = [...m.scores];
    m.balls = [...m.balls];
    return m;
  }

  clone(): Match {
    return Match.from_json(JSON.parse(JSON.stringify(this)));
  }

  get opponent(): number {
    return 1 - this.striker;
  }

  get level(): boolean {
    return this.scores[0] === this.scores[1];
  }

  get leader(): number {
    if (this.level)
      return -1;
    return this.scores[0] > this.scores[1] ? 0 : 1;
  }

  // Break-off played.
  can_start(): boolean {
    return this.phase === 'ready';
  }

  start(): void {
    console.assert(this.can_start());
    this.phase = 'play';
  }

  // The striker played a shot; ball in hand, if any, has been used.
  shot_played(): void {
    this.last_shooter = this.striker;
    if (this.balls_done)
      this.balls = [];
    this.ball_in_hand = false;
  }

  can_set_striker(pid: number): boolean {
    return (this.phase === 'ready' || this.phase === 'play') && pid !== this.striker;
  }

  set_striker(pid: number): void {
    console.assert(this.can_set_striker(pid));
    this.striker = pid;
    this.balls = [];
    this.balls_done = false;
    this.shot_points = 0;
    // Before the break-off, this changes who breaks.
    if (this.phase === 'ready')
      this.breaker = pid;
    this.ball_in_hand = false;
  }

  // Shot clock reset: the other player's turn, unless the striker scored.
  // Returns true if the turn passes.
  shot_clock_reset(): boolean {
    const scored: boolean = this.shot_points > 0;
    this.balls_done = true;
    this.shot_points = 0;
    return this.phase === 'play' && !scored;
  }

  can_add(delta: number): boolean {
    if (this.phase !== 'play')
      return false;
    return this.scores[this.striker] + delta >= 0;
  }

  // Points one by one: counts up or down the value of the last ball.
  add(delta: number): void {
    console.assert(this.can_add(delta));
    this.new_balls();
    const value: number = (this.balls.pop() ?? 0) + delta;
    if (value > MAX_ADD_POINTS)
      this.balls.push(MAX_ADD_POINTS, value - MAX_ADD_POINTS);
    else if (value > 0)
      this.balls.push(value);
    this.add_score(delta);
  }

  // The value of a ball at once.
  pot(value: number): void {
    console.assert(this.can_add(value));
    this.new_balls();
    this.balls.push(value);
    this.add_score(value);
  }

  private new_balls(): void {
    if (this.balls_done)
      this.balls = [];
    this.balls_done = false;
  }

  private add_score(delta: number): void {
    this.scores[this.striker] += delta;
    this.shot_points += delta;
  }

  can_foul(): boolean {
    return this.phase === 'play';
  }

  // Foul by the other player: pid comes to the table with the penalty and ball
  // in hand.
  foul(pid: number, points: number): void {
    console.assert(this.can_foul());
    if (pid !== this.striker)
      this.set_striker(pid);
    this.balls = [];
    this.add_score(points);
    this.shot_points = 0;
    this.ball_in_hand = true;
  }

  can_end_frame(): boolean {
    return this.phase === 'play';
  }

  // Level scores go to a blue ball shoot-out, played and refereed by the
  // marker, who then enters the winner.
  end_frame(): void {
    console.assert(this.can_end_frame());
    this.ball_in_hand = false;
    if (this.level) {
      this.phase = 'tie';
    } else {
      this.winner = this.leader;
      this.phase = 'over';
    }
  }

  can_set_winner(): boolean {
    return this.phase === 'tie';
  }

  set_winner(pid: number): void {
    console.assert(this.can_set_winner());
    this.winner = pid;
    this.phase = 'over';
  }
}

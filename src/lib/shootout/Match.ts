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
  // Balls potted with the current shot, by value. Resetting the shot clock
  // moves them to the history.
  balls: number[] = [];
  // Balls potted earlier, for each player one row per visit with pots.
  visits: number[][][] = [[], []];
  // Whose last visit is still going on, -1 if nobody's.
  visit_pid: number = -1;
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
    // The other player's shot ends a visit.
    if (this.visit_pid !== this.striker)
      this.visit_pid = -1;
    this.ball_in_hand = false;
  }

  can_set_striker(pid: number): boolean {
    return (this.phase === 'ready' || this.phase === 'play') && pid !== this.striker;
  }

  set_striker(pid: number): void {
    console.assert(this.can_set_striker(pid));
    this.commit_balls();
    this.striker = pid;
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
    this.commit_balls();
    this.shot_points = 0;
    return this.phase === 'play' && !scored;
  }

  can_add(delta: number): boolean {
    if (this.phase !== 'play')
      return false;
    return this.scores[this.striker] + delta >= 0;
  }

  // No balls in the current shot, so ±1 can correct the last ball potted.
  get can_fix_history(): boolean {
    return !this.balls.length && this.visits[this.striker].length > 0;
  }

  // Points one by one: counts up or down the value of the last ball, in the
  // current shot or, as a correction, in the history.
  add(delta: number, history: boolean = false): void {
    console.assert(this.can_add(delta));
    console.assert(!history || this.can_fix_history);
    const visits: number[][] = this.visits[this.striker];
    const row: number[] = history ? visits[visits.length - 1] : this.balls;
    const value: number = (row.pop() ?? 0) + delta;
    if (value > MAX_ADD_POINTS)
      row.push(MAX_ADD_POINTS, value - MAX_ADD_POINTS);
    else if (value > 0)
      row.push(value);
    if (history && !row.length) {
      visits.pop();
      this.visit_pid = -1;
    }
    // A correction is not something scored with this shot.
    if (history)
      this.scores[this.striker] += delta;
    else
      this.add_score(delta);
  }

  // Take back the balls of the current shot.
  clear_shot(): void {
    const points: number = this.balls.reduce((sum, value) => sum + value, 0);
    this.balls = [];
    this.add_score(-points);
  }

  // The value of a ball at once.
  pot(value: number): void {
    console.assert(this.can_add(value));
    this.balls.push(value);
    this.add_score(value);
  }

  // Move the balls of the shot to the history.
  private commit_balls(): void {
    if (!this.balls.length)
      return;
    const visits: number[][] = this.visits[this.striker];
    if (this.visit_pid === this.striker)
      visits[visits.length - 1].push(...this.balls);
    else
      visits.push([...this.balls]);
    this.visit_pid = this.striker;
    this.balls = [];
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
    this.commit_balls();
    this.visit_pid = -1;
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
    this.commit_balls();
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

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
// Resetting the shot clock passes the turn, unless the striker scored with the
// shot. Points entered just after that are a pot too: they go to the player who
// played the shot, who stays at the table.
//
// A foul brings the other player to the table with the penalty and ball in
// hand.

export type Phase = 'ready' | 'play' | 'tie' | 'over';

export class Match {
  names: string[] = ['', ''];
  scores: number[] = [0, 0];
  breaker: number = 0;
  striker: number = 0;
  phase: Phase = 'ready';
  // Who played the last shot, -1 before the break-off.
  last_shooter: number = -1;
  // Has the striker played a shot this turn?
  shot_in_turn: boolean = false;
  // Net points scored with the last shot.
  shot_points: number = 0;
  // The turn was passed by resetting the shot clock, and nothing since.
  turn_passed: boolean = false;
  // Net points the striker received before their first shot of the turn.
  foul_points: number = 0;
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
    this.shot_points = 0;
    this.turn_passed = false;
    this.shot_in_turn = true;
    this.ball_in_hand = false;
  }

  can_set_striker(pid: number): boolean {
    return (this.phase === 'ready' || this.phase === 'play') && pid !== this.striker;
  }

  set_striker(pid: number): void {
    console.assert(this.can_set_striker(pid));
    this.striker = pid;
    this.turn_passed = false;
    // Before the break-off, this changes who breaks.
    if (this.phase === 'ready')
      this.breaker = pid;
    // Coming back after their own shot, e.g. a pot, continues the turn.
    this.shot_in_turn = this.last_shooter === pid;
    this.foul_points = 0;
    this.ball_in_hand = false;
  }

  // Table ready after a shot: the other player's turn, unless it was a pot.
  can_pass_turn(): boolean {
    return this.phase === 'play' && this.shot_points <= 0;
  }

  pass_turn(): void {
    console.assert(this.can_pass_turn());
    this.set_striker(this.opponent);
    this.turn_passed = true;
  }

  // Pot entered after the turn was passed: back to the player who shot.
  late_pot(points: number): void {
    console.assert(this.turn_passed);
    this.set_striker(this.last_shooter);
    this.add(points);
  }

  can_add(delta: number): boolean {
    if (this.phase !== 'play')
      return false;
    return this.scores[this.striker] + delta >= 0;
  }

  add(delta: number): void {
    console.assert(this.can_add(delta));
    this.scores[this.striker] += delta;
    if (this.shot_in_turn) {
      this.shot_points += delta;
    } else {
      this.foul_points += delta;
      this.ball_in_hand = this.foul_points > 0;
    }
  }

  // Has the striker come to the table after the other player's shot, without
  // points or a shot of their own yet? Points for them now are foul points.
  get incoming(): boolean {
    return this.phase === 'play' && !this.shot_in_turn && !this.ball_in_hand
      && this.last_shooter === this.opponent;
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
    this.shot_in_turn = false;
    this.turn_passed = false;
    this.add(points);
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

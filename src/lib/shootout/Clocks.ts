// SPDX-License-Identifier: AGPL-3.0-or-later

// Frame clock and shot clock of a shoot-out frame.
//
// Pure: every method takes the current time. Deliberately kept out of undo:
// correcting the score must never rewind time.
//
// Shot clock, driven by a single hold-to-play button:
//
//   idle --press--> in_play --release--> counting --press--> in_play ...
//
// Press when the cue ball is struck; the shot clock is hidden while the balls
// run and are respotted. Release when the table is ready: the next shot clock
// starts. The first press is the break-off, which starts the frame clock.

import { FRAME_MS, shot_limit_ms } from './rules.ts';

export type ShotState = 'idle' | 'in_play' | 'counting';

class Stopwatch {
  acc: number = 0;
  since: number = null;

  get running(): boolean {
    return this.since !== null;
  }

  start(now: number): void {
    if (!this.running)
      this.since = now;
  }

  stop(now: number): void {
    if (this.running) {
      this.acc += now - this.since;
      this.since = null;
    }
  }

  reset(): void {
    this.acc = 0;
    this.since = null;
  }

  read(now: number): number {
    return this.acc + (this.running ? now - this.since : 0);
  }
}

export class Clocks {
  started: boolean = false;
  finished: boolean = false;
  paused: boolean = false;
  shot_state: ShotState = 'idle';
  shot_limit: number = 0;
  // The marker cancelled the time foul for the current shot clock.
  foul_waived: boolean = false;
  private frame: Stopwatch = new Stopwatch();
  private shot: Stopwatch = new Stopwatch();

  static from_json(source: any): Clocks {
    const c = new Clocks();
    Object.assign(c, source);
    c.frame = Object.assign(new Stopwatch(), source?.frame);
    c.shot = Object.assign(new Stopwatch(), source?.shot);
    return c;
  }

  // Frame clock

  frame_elapsed(now: number): number {
    return Math.min(this.frame.read(now), FRAME_MS);
  }

  frame_remaining(now: number): number {
    return FRAME_MS - this.frame_elapsed(now);
  }

  // Override by the marker.
  set_frame_remaining(ms: number, now: number): void {
    const running: boolean = this.frame.running;
    this.frame.reset();
    this.frame.acc = FRAME_MS - Math.min(FRAME_MS, Math.max(0, ms));
    if (running)
      this.frame.start(now);
  }

  is_time_up(now: number): boolean {
    return this.started && this.frame_remaining(now) <= 0;
  }

  // Stop everything at the end of the frame (time up or all balls potted).
  finish(now: number): void {
    this.frame.stop(now);
    this.shot.reset();
    this.shot_state = 'idle';
    this.finished = true;
  }

  // Undo of the end of frame.
  unfinish(now: number): void {
    if (!this.finished)
      return;
    this.finished = false;
    if (this.started && !this.paused)
      this.frame.start(now);
  }

  // Shot clock

  can_shot_press(): boolean {
    return !this.paused && !this.finished && this.shot_state !== 'in_play';
  }

  shot_press(now: number): void {
    console.assert(this.can_shot_press());
    if (!this.started) {
      this.started = true;
      this.frame.start(now);
    }
    this.shot.reset();
    this.foul_waived = false;
    this.shot_state = 'in_play';
  }

  can_shot_release(): boolean {
    return !this.paused && this.shot_state === 'in_play';
  }

  shot_release(now: number): void {
    console.assert(this.can_shot_release());
    this._start_shot(now);
  }

  // After a foul the incoming player gets a full shot clock.
  restart_shot(now: number): void {
    if (!this.started || this.finished)
      return;
    this._start_shot(now);
    if (this.paused)
      this.shot.stop(now);
  }

  private _start_shot(now: number): void {
    this.shot.reset();
    this.foul_waived = false;
    if (this.is_time_up(now)) {
      // No more shots after the hooter.
      this.shot_state = 'idle';
      return;
    }
    this.shot_limit = shot_limit_ms(this.frame_elapsed(now));
    this.shot.start(now);
    this.shot_state = 'counting';
  }

  // Remaining shot time, negative when over the limit, null when not counting.
  shot_remaining(now: number): number {
    if (this.shot_state !== 'counting')
      return null;
    return this.shot_limit - this.shot.read(now);
  }

  is_shot_expired(now: number): boolean {
    return this.shot_state === 'counting' && this.shot_remaining(now) <= 0;
  }

  // Pause both clocks, e.g. for a stoppage.

  can_pause(): boolean {
    return this.started && !this.finished;
  }

  toggle_pause(now: number): void {
    console.assert(this.can_pause() || this.paused);
    if (this.paused) {
      this.paused = false;
      if (this.finished)
        return;
      this.frame.start(now);
      if (this.shot_state === 'counting')
        this.shot.start(now);
    } else {
      this.paused = true;
      this.frame.stop(now);
      this.shot.stop(now);
    }
  }
}

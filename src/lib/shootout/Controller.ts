// SPDX-License-Identifier: AGPL-3.0-or-later

// Glue between input actions, the undoable score state (Match) and the clocks.
// Pure TypeScript: the current time is always passed in, storage is injected.

import { Action, add_points } from '../input/actions.ts';
import { Clocks } from './Clocks.ts';
import { Match } from './Match.ts';
import type { Phase } from './Match.ts';
import { FRAME_MS, FRAME_WARN_MS, MAX_FOUL_POINTS, SHOT_WARN_MS, TAP_GUARD_MS, TIME_FOUL_GUARD_MS, TIME_FOUL_POINTS } from './rules.ts';

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type Level = 'none' | 'ok' | 'warn' | 'alert' | 'edit';
export type ShotLevel = 'hidden' | 'held' | 'ok' | 'warn' | 'expired';

export interface View {
  names: string[];
  scores: number[];
  striker: number;            // -1 when nobody is at the table
  selected: number;           // tie: player selected as the winner, or -1
  preview: number;            // time foul: player whose score includes the pending penalty, or -1
  foul_penalty: number;       // time foul awaiting confirmation: penalty points, or 0
  phase: Phase;
  winner: number;
  paused: boolean;
  time_up: boolean;
  frame_text: string;
  frame_level: Level;
  shot_text: string;
  shot_level: ShotLevel;
  shot_fraction: number;      // remaining / limit, 0..1
  banner: string;
  banner_level: Level;
  hint: string;
}

const SAVE_VERSION: number = 1;

// m:ss, rounding up so that 0:00 is shown only when time is really up.
export function format_clock(ms: number): string {
  const total: number = Math.max(0, Math.ceil(ms / 1000));
  const min: number = Math.floor(total / 60);
  const sec: number = total % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export class Controller {
  private stack: Match[] = [new Match()];
  private index: number = 0;
  clocks: Clocks = new Clocks();
  private store: Store;
  private key: string;
  // Blue ball winner selected but not yet confirmed. Not saved.
  private tie_choice: number = -1;
  // Time foul penalty awaiting confirmation, 0 if none. Not saved.
  private foul_penalty: number = 0;
  // Keys for the time foul are ignored until this time.
  private foul_guard_until: number = 0;
  // Frame clock override being edited: new remaining time, null if none.
  private clock_edit: number = null;
  private resume_after_edit: boolean = false;
  // Shot button held down: state to go back to if it turns out to be a tap.
  private pending_press: { at: number, match: string, clocks: string } = null;

  constructor(store: Store = null, key: string = 'shootout-save') {
    this.store = store;
    this.key = key;
  }

  get match(): Match {
    return this.stack[this.index];
  }

  new_match(names: string[], breaker: number): void {
    this.stack = [new Match(names, breaker)];
    this.index = 0;
    this.clocks = new Clocks();
    this.tie_choice = -1;
    this.foul_penalty = 0;
    this.clock_edit = null;
    this.pending_press = null;
    this.save();
  }

  // Persistence

  save(): void {
    if (!this.store)
      return;
    const data = { version: SAVE_VERSION, stack: this.stack, index: this.index, clocks: this.clocks };
    this.store.setItem(this.key, JSON.stringify(data));
  }

  // Returns true if a saved frame was restored.
  restore(): boolean {
    if (!this.store)
      return false;
    try {
      const data = JSON.parse(this.store.getItem(this.key));
      if (!data || data.version !== SAVE_VERSION || !Array.isArray(data.stack) || !data.stack.length)
        return false;
      this.stack = data.stack.map((s: object) => Match.from_json(s));
      this.index = Math.min(Math.max(0, data.index), this.stack.length - 1);
      this.clocks = Clocks.from_json(data.clocks);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Undo

  private push(): void {
    const next: Match = this.match.clone();
    this.stack.splice(++this.index, this.stack.length, next);
  }

  can_undo(): boolean {
    return this.index > 0;
  }

  can_redo(): boolean {
    return this.index + 1 < this.stack.length;
  }

  private sync_clocks(now: number): void {
    this.tie_choice = -1;
    this.foul_penalty = 0;
    if (this.match.phase === 'tie' || this.match.phase === 'over')
      this.clocks.finish(now);
    else
      this.clocks.unfinish(now);
  }

  undo(now: number): boolean {
    if (!this.can_undo())
      return false;
    this.index--;
    this.sync_clocks(now);
    return true;
  }

  redo(now: number): boolean {
    if (!this.can_redo())
      return false;
    this.index++;
    this.sync_clocks(now);
    return true;
  }

  // Direct operations, also used by touch input

  set_striker(pid: number): boolean {
    if (!this.match.can_set_striker(pid))
      return false;
    this.push();
    this.match.set_striker(pid);
    return true;
  }

  add_points(delta: number): boolean {
    if (!this.match.can_add(delta))
      return false;
    this.push();
    this.match.add(delta);
    return true;
  }

  pick_winner(pid: number): boolean {
    if (!this.match.can_set_winner())
      return false;
    this.push();
    this.match.set_winner(pid);
    this.tie_choice = -1;
    return true;
  }

  select_winner(pid: number): boolean {
    if (!this.match.can_set_winner() || this.tie_choice === pid)
      return false;
    this.tie_choice = pid;
    return true;
  }

  end_frame(now: number): boolean {
    if (!this.match.can_end_frame())
      return false;
    this.push();
    this.match.end_frame();
    this.clocks.finish(now);
    this.tie_choice = -1;
    return true;
  }

  // Time foul: starts by itself when the shot clock runs out, or by hand. The
  // marker adjusts the penalty (5, or the value of the ball on) and confirms.
  // The opponent then comes to the table with the penalty and ball in hand.

  // Call regularly. Returns true if a time foul started.
  tick(now: number): boolean {
    if (this.clocks.foul_waived || this.clocks.paused || !this.clocks.is_shot_expired(now))
      return false;
    if (!this.start_time_foul(now))
      return false;
    this.foul_guard_until = now + TIME_FOUL_GUARD_MS;
    return true;
  }

  get time_foul_pending(): boolean {
    return this.foul_penalty > 0;
  }

  start_time_foul(now: number): boolean {
    if (this.time_foul_pending || !this.match.can_time_foul() || this.clocks.is_time_up(now))
      return false;
    this.foul_penalty = TIME_FOUL_POINTS;
    this.foul_guard_until = 0;
    return true;
  }

  adjust_time_foul(delta: number): boolean {
    const penalty: number = Math.min(MAX_FOUL_POINTS, Math.max(TIME_FOUL_POINTS, this.foul_penalty + delta));
    if (!this.time_foul_pending || penalty === this.foul_penalty)
      return false;
    this.foul_penalty = penalty;
    return true;
  }

  cancel_time_foul(): boolean {
    if (!this.time_foul_pending)
      return false;
    this.foul_penalty = 0;
    // Do not start it again for this shot.
    this.clocks.foul_waived = true;
    return true;
  }

  confirm_time_foul(now: number): boolean {
    if (!this.time_foul_pending || now < this.foul_guard_until)
      return false;
    const penalty: number = this.foul_penalty;
    this.foul_penalty = 0;
    // The foul counts even if the frame time ran out before confirming it.
    if (this.match.can_time_foul()) {
      this.push();
      this.match.time_foul(penalty);
      this.clocks.restart_shot(now);
    }
    return true;
  }

  // Shortcut used by tests and touch input.
  time_foul(now: number, penalty: number = TIME_FOUL_POINTS): boolean {
    if (!this.start_time_foul(now))
      return false;
    this.adjust_time_foul(penalty - TIME_FOUL_POINTS);
    return this.confirm_time_foul(now);
  }

  // Shot button pressed: cue ball struck.
  shot_down(now: number): boolean {
    const m: Match = this.match;
    if (m.phase !== 'ready' && m.phase !== 'play')
      return false;
    if (!this.clocks.can_shot_press() || this.clocks.is_time_up(now))
      return false;
    this.pending_press = { at: now, match: JSON.stringify(m), clocks: JSON.stringify(this.clocks) };
    // The break-off and using ball in hand are not undoable score changes;
    // update the current snapshot in place.
    if (m.can_start())
      m.start();
    m.shot_played();
    this.clocks.shot_press(now);
    return true;
  }

  // Shot button released: table ready, reset the shot clock and pass the turn.
  // A release soon after the press was an accidental tap: go back to where we
  // were. After time up there is no next shot, so the striker stays.
  shot_up(now: number): boolean {
    const pending = this.pending_press;
    this.pending_press = null;
    if (!this.clocks.can_shot_release())
      return false;
    if (pending && now - pending.at < TAP_GUARD_MS) {
      this.stack[this.index] = Match.from_json(JSON.parse(pending.match));
      this.clocks = Clocks.from_json(JSON.parse(pending.clocks));
      return true;
    }
    this.clocks.shot_release(now);
    if (this.clocks.shot_state === 'counting')
      this.set_striker(this.match.opponent);
    return true;
  }

  // Menu: end the frame before time is up, e.g. all balls potted.
  end_frame_now(now: number): boolean {
    const changed: boolean = this.end_frame(now);
    if (changed)
      this.save();
    return changed;
  }

  // Frame clock override. Both clocks are stopped while editing.

  get clock_editing(): boolean {
    return this.clock_edit !== null;
  }

  can_edit_clock(): boolean {
    const phase: Phase = this.match.phase;
    return !this.clock_editing && !this.time_foul_pending && (phase === 'ready' || phase === 'play');
  }

  start_clock_edit(now: number): boolean {
    if (!this.can_edit_clock())
      return false;
    this.clock_edit = Math.ceil(this.clocks.frame_remaining(now) / 1000) * 1000;
    this.resume_after_edit = this.clocks.can_pause() && !this.clocks.paused;
    if (this.resume_after_edit)
      this.clocks.toggle_pause(now);
    this.save();
    return true;
  }

  private end_clock_edit(apply: boolean, now: number): void {
    if (apply)
      this.clocks.set_frame_remaining(this.clock_edit, now);
    this.clock_edit = null;
    if (this.resume_after_edit)
      this.clocks.toggle_pause(now);
    this.resume_after_edit = false;
  }

  // Everything but the arrows, enter and menu (Esc) is ignored.
  private dispatch_clock_edit(action: Action, now: number): void {
    const steps: Partial<Record<Action, number>> = {
      [Action.UP]: 1000,
      [Action.DOWN]: -1000,
      [Action.RIGHT]: 60 * 1000,
      [Action.LEFT]: -60 * 1000,
    };

    if (action === Action.ENTER || action === Action.MENU)
      this.end_clock_edit(action === Action.ENTER, now);
    else if (steps[action])
      this.clock_edit = Math.min(FRAME_MS, Math.max(0, this.clock_edit + steps[action]));
  }

  // Touch input: tap a player to bring them to the table, or to pick the
  // blue ball winner.
  tap_player(pid: number, now: number): boolean {
    let changed: boolean;
    if (this.clock_editing)
      changed = false;
    else if (this.time_foul_pending)
      changed = this.confirm_time_foul(now);
    else if (this.match.phase === 'tie')
      changed = this.pick_winner(pid);
    else
      changed = this.set_striker(pid);
    if (changed)
      this.save();
    return changed;
  }

  toggle_pause(now: number): boolean {
    if (!this.clocks.can_pause() && !this.clocks.paused)
      return false;
    this.clocks.toggle_pause(now);
    return true;
  }

  // While a time foul is pending, every action goes to it: up/down adjust,
  // menu (Esc) cancels, anything else confirms.
  private dispatch_time_foul(action: Action, now: number): boolean {
    if (now < this.foul_guard_until && action !== Action.MENU)
      return true;
    switch (action) {
    case Action.UP:
      this.adjust_time_foul(1);
      return true;
    case Action.DOWN:
      this.adjust_time_foul(-1);
      return true;
    case Action.MENU:
      return this.cancel_time_foul();
    case Action.SHOT_UP:
      // Release of a key held before the time foul started.
      return true;
    default:
      return this.confirm_time_foul(now);
    }
  }

  // Button input. Returns true if the action was consumed. Changes are saved.
  dispatch(action: Action, now: number): boolean {
    const m: Match = this.match;
    let changed: boolean = false;

    if (this.clock_editing) {
      this.dispatch_clock_edit(action, now);
      this.save();
      return true;
    }

    if (this.time_foul_pending) {
      changed = this.dispatch_time_foul(action, now);
      this.save();
      return changed;
    }

    const points: number = add_points(action);
    if (points) {
      changed = this.add_points(points);
      if (changed)
        this.save();
      return changed;
    }

    switch (action) {
    case Action.SHOT_DOWN:
      changed = this.shot_down(now);
      break;
    case Action.SHOT_UP:
      changed = this.shot_up(now);
      break;
    case Action.LEFT:
    case Action.RIGHT: {
      const pid: number = action === Action.LEFT ? 0 : 1;
      changed = m.phase === 'tie' ? this.select_winner(pid) : this.set_striker(pid);
      break;
    }
    case Action.UP:
      changed = this.add_points(1);
      break;
    case Action.DOWN:
      changed = this.add_points(-1);
      break;
    case Action.ENTER:
      if (m.phase === 'tie' && this.tie_choice >= 0)
        changed = this.pick_winner(this.tie_choice);
      else if (m.phase === 'play' && this.clocks.is_time_up(now))
        changed = this.end_frame(now);
      break;
    case Action.TIME_FOUL:
      changed = this.start_time_foul(now);
      break;
    case Action.UNDO:
      changed = this.undo(now);
      break;
    case Action.REDO:
      changed = this.redo(now);
      break;
    case Action.SET_CLOCK:
      changed = this.start_clock_edit(now);
      break;
    case Action.PAUSE:
      changed = this.toggle_pause(now);
      break;
    default:
      // MENU and HELP are handled by the UI, OTHER means nothing here.
      break;
    }

    if (changed)
      this.save();

    return changed;
  }

  view(now: number): View {
    const m: Match = this.match;
    const c: Clocks = this.clocks;
    const time_up: boolean = c.is_time_up(now) && m.phase === 'play';
    const playing: boolean = m.phase === 'ready' || m.phase === 'play';

    const frame_remaining: number = this.clock_editing ? this.clock_edit : c.frame_remaining(now);
    let frame_level: Level = 'ok';
    if (this.clock_editing)
      frame_level = 'edit';
    else if (c.is_time_up(now))
      frame_level = 'alert';
    else if (c.started && frame_remaining <= FRAME_WARN_MS)
      frame_level = 'warn';

    let shot_text: string = '';
    let shot_level: ShotLevel = 'hidden';
    let shot_fraction: number = 0;
    const shot_remaining: number = c.shot_remaining(now);
    if (playing && !time_up) {
      if (c.shot_state === 'in_play') {
        shot_level = 'held';
      } else if (shot_remaining !== null) {
        const sec: number = Math.max(0, Math.ceil(shot_remaining / 1000));
        shot_text = `${sec}`;
        shot_fraction = Math.max(0, shot_remaining / c.shot_limit);
        if (shot_remaining <= 0)
          shot_level = 'expired';
        else if (shot_remaining <= SHOT_WARN_MS)
          shot_level = 'warn';
        else
          shot_level = 'ok';
      }
    }

    // Frozen at zero while the time foul is being dealt with.
    if (this.time_foul_pending) {
      shot_text = '0';
      shot_level = 'expired';
      shot_fraction = 0;
    }

    let banner: string = '';
    let banner_level: Level = 'none';
    let hint: string = '';

    const scores: number[] = [...m.scores];
    let preview: number = -1;

    if (this.clock_editing) {
      banner = 'Set clock';
      banner_level = 'edit';
      hint = '↑ / ↓: seconds, ← / →: minutes, Enter: apply, Esc: cancel';
    } else if (this.time_foul_pending) {
      preview = m.opponent;
      scores[preview] += this.foul_penalty;
      hint = `+${this.foul_penalty} ${m.names[preview]} — ↑ / ↓: adjust, any key: confirm, Esc: cancel`;
    } else if (m.phase === 'over') {
      banner = `${m.names[m.winner]} wins`;
      banner_level = 'ok';
      hint = 'Esc: menu';
    } else if (m.phase === 'tie') {
      banner = 'Blue ball';
      banner_level = 'warn';
      hint = this.tie_choice < 0 ? 'Blue ball winner: ← / →' : `Enter: ${m.names[this.tie_choice]} wins`;
    } else if (c.paused) {
      banner = 'Paused';
      banner_level = 'warn';
      hint = 'P: resume';
    } else if (time_up) {
      banner = 'Time up';
      banner_level = 'alert';
      hint = 'Score the last shot, then Enter: end frame';
    } else if (m.phase === 'ready') {
      banner = 'Break-off';
      banner_level = 'ok';
      hint = '← / →: who breaks — hold Space when the cue ball is struck';
    } else if (shot_level === 'expired') {
      hint = 'T: time foul (+5)';
    } else if (m.ball_in_hand) {
      banner = 'Ball in hand';
      banner_level = 'warn';
    }

    return {
      names: [...m.names],
      scores,
      striker: playing ? m.striker : -1,
      selected: m.phase === 'tie' ? this.tie_choice : -1,
      preview,
      foul_penalty: this.foul_penalty,
      phase: m.phase,
      winner: m.winner,
      paused: c.paused && !this.clock_editing,
      time_up,
      frame_text: format_clock(frame_remaining),
      frame_level,
      shot_text,
      shot_level,
      shot_fraction,
      banner,
      banner_level,
      hint,
    };
  }
}

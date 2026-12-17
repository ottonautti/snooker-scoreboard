// SPDX-License-Identifier: AGPL-3.0-or-later

// Glue between input actions, the undoable score state (Match) and the clocks.
// Pure TypeScript: the current time is always passed in, storage is injected.

import { Action, add_points } from '../input/actions.ts';
import { Clocks } from './Clocks.ts';
import { Match } from './Match.ts';
import type { Phase } from './Match.ts';
import { FRAME_MS, FRAME_WARN_MS, MAX_FOUL_POINTS, MIN_FOUL_POINTS, SHOW_VISITS, SHOT_WARN_MS, TAP_GUARD_MS, TIME_FOUL_GUARD_MS, TIME_FOUL_POINTS, MAX_REDS_IN_SHOT } from './rules.ts';

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type Level = 'none' | 'ok' | 'warn' | 'alert' | 'edit';
export type ShotLevel = 'hidden' | 'held' | 'ok' | 'warn' | 'expired';

// Balls by value, with the running number of the first one to identify them.
export interface BallRow {
  first: number;
  balls: number[];
}

export interface View {
  names: string[];
  scores: number[];
  striker: number;            // -1 when nobody is at the table
  selected: number;           // tie: player selected as the winner, or -1
  preview: number;            // foul: player who receives the pending penalty, or -1
  shot_balls: BallRow;        // balls the striker potted with the current shot
  history: BallRow[][];       // for each player, balls of the latest visits, newest first
  foul_title: string;         // foul awaiting confirmation, or empty
  foul_penalty: number;       // its penalty points, or 0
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

// A foul being entered. Both clocks are stopped until it is confirmed.
interface Foul {
  title: string;
  pid: number;                // receives the penalty
  penalty: number;
  min: number;
  time: boolean;              // time foul
}

function latest_visits(visits: number[][]): BallRow[] {
  let first: number = 0;
  const rows: BallRow[] = visits.map((balls) => {
    const row: BallRow = { first, balls: [...balls] };
    first += balls.length;
    return row;
  });
  return rows.slice(-SHOW_VISITS).reverse();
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
  // Foul awaiting confirmation. Not saved.
  private pending_foul: Foul = null;
  // Keys for the foul are ignored until this time.
  private foul_guard_until: number = 0;
  // Frame clock override being edited: new remaining time, null if none.
  private clock_edit: number = null;
  // Undo index right after a number key since the shot clock was last reset,
  // -1 if none.
  // Not saved.
  // Identified by the snapshot it made: any other change makes another one.
  private shot_entry: { match: Match, reds: number } | null = null;
  // Snapshot made by a correction of the history: ↑ may continue it.
  private history_fix: Match | null = null;
  // Asking whether to reset the shot clock when resuming. Not saved.
  private resume_prompt: boolean = false;
  // Clocks stopped by us, to be resumed after the foul or the override.
  private resume_after: boolean = false;
  // Shot button released while the clocks were stopped.
  private released: boolean = false;
  // Shot button held down: state to go back to if it turns out to be a tap.
  private pending_press: { at: number, index: number, match: string, clocks: string, entry: { match: Match, reds: number } | null } = null;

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
    this.pending_foul = null;
    this.clock_edit = null;
    this.resume_prompt = false;
    this.resume_after = false;
    this.released = false;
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
    this.pending_foul = null;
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

  // Balls of the same value, one undo step.
  pot(value: number, count: number = 1): boolean {
    if (!this.match.can_add(value * count))
      return false;
    this.push();
    for (let i = 0; i < count; i++)
      this.match.pot(value);
    return true;
  }

  // ↓ with no balls in the current shot corrects the last one potted, and so
  // does ↑ right after it. Otherwise ↑ is the first point of a new ball.
  add_points(delta: number): boolean {
    if (!this.match.can_add(delta))
      return false;
    const history: boolean = this.match.can_fix_history
      && (delta < 0 || this.history_fix === this.match);
    this.push();
    this.match.add(delta, history);
    this.history_fix = history ? this.match : null;
    return true;
  }

  // Backspace / 0: take back the balls of the current shot.
  clear_shot(): boolean {
    if (!this.match.balls.length)
      return false;
    this.push();
    this.match.clear_shot();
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

  // Stop both clocks while the marker deals with something.
  private stop_clocks(now: number): void {
    this.released = false;
    this.resume_after = this.clocks.can_pause() && !this.clocks.paused;
    if (this.resume_after)
      this.clocks.toggle_pause(now);
  }

  private resume_clocks(now: number): void {
    if (this.resume_after)
      this.clocks.toggle_pause(now);
    this.resume_after = false;
    if (this.released)
      this.shot_up(now);
    this.released = false;
  }

  // Fouls: both clocks stop, the penalty is shown below the score of the
  // player who receives it, and the marker adjusts and confirms it. That player then
  // comes to the table with ball in hand and a full shot clock.

  get foul_pending(): boolean {
    return this.pending_foul !== null;
  }

  private open_foul(foul: Foul, now: number): boolean {
    if (this.foul_pending || !this.match.can_foul())
      return false;
    this.pending_foul = foul;
    this.foul_guard_until = 0;
    this.pending_press = null;
    this.stop_clocks(now);
    return true;
  }

  // Foul on the last shot, also while the balls are still running.
  start_foul(now: number): boolean {
    if (this.match.last_shooter < 0)
      return false;
    return this.open_foul({
      title: 'Foul',
      pid: 1 - this.match.last_shooter,
      penalty: MIN_FOUL_POINTS,
      min: MIN_FOUL_POINTS,
      time: false,
    }, now);
  }

  start_time_foul(now: number): boolean {
    if (this.clocks.is_time_up(now))
      return false;
    return this.open_foul({
      title: 'Time foul',
      pid: this.match.opponent,
      penalty: TIME_FOUL_POINTS,
      min: TIME_FOUL_POINTS,
      time: true,
    }, now);
  }

  // Call regularly: a time foul starts by itself when the shot clock runs out.
  // Returns true if it did.
  tick(now: number): boolean {
    if (this.clocks.foul_waived || this.clocks.paused || !this.clocks.is_shot_expired(now))
      return false;
    if (!this.start_time_foul(now))
      return false;
    this.foul_guard_until = now + TIME_FOUL_GUARD_MS;
    return true;
  }

  private adjust_foul(delta: number): void {
    const f: Foul = this.pending_foul;
    f.penalty = Math.min(MAX_FOUL_POINTS, Math.max(f.min, f.penalty + delta));
  }

  private cancel_foul(now: number): boolean {
    // Do not start a time foul again for this shot.
    if (this.pending_foul.time)
      this.clocks.foul_waived = true;
    this.pending_foul = null;
    this.resume_clocks(now);
    return true;
  }

  private confirm_foul(now: number): boolean {
    if (now < this.foul_guard_until)
      return false;
    const f: Foul = this.pending_foul;
    this.pending_foul = null;
    this.push();
    this.match.foul(f.pid, f.penalty);
    this.released = false;
    this.resume_clocks(now);
    this.clocks.restart_shot(now);
    return true;
  }

  // One shot clock is one strike, one ball potted, or up to three reds: a number key
  // replaces one pressed right before it since the last reset of the shot
  // clock. A fat finger.
  private shot_number(points: number): boolean {
    const entry = this.shot_entry;
    const replace: boolean = entry !== null && entry.match === this.match;
    // Except reds: up to three can go in together, 1 again cycles 1, 2, 3.
    const reds: number = points !== 1 ? 0 : replace ? entry.reds % MAX_REDS_IN_SHOT + 1 : 1;

    if (replace)
      this.index--;
    if (!this.pot(points, Math.max(reds, 1))) {
      if (replace)
        this.index++;
      return false;
    }
    this.shot_entry = { match: this.match, reds };
    return true;
  }

  // Shot button pressed: cue ball struck.
  shot_down(now: number): boolean {
    const m: Match = this.match;
    if (m.phase !== 'ready' && m.phase !== 'play')
      return false;
    if (!this.clocks.can_shot_press() || this.clocks.is_time_up(now))
      return false;
    this.pending_press = { at: now, index: this.index, match: JSON.stringify(m), clocks: JSON.stringify(this.clocks), entry: this.shot_entry };
    // The break-off and using ball in hand are not undoable score changes;
    // update the current snapshot in place.
    if (m.can_start())
      m.start();
    m.shot_played();
    this.clocks.shot_press(now);
    // A new strike: the next number is a new ball.
    this.shot_entry = null;
    return true;
  }

  // Shot button released: table ready, reset the shot clock and pass the turn,
  // unless the striker scored since the previous reset.
  // A release soon after the press was an accidental tap: go back to where we
  // were. After time up there is no next shot, so the striker stays.
  shot_up(now: number): boolean {
    const pending = this.pending_press;
    this.pending_press = null;
    if (!this.clocks.can_shot_release())
      return false;
    // Points entered meanwhile mean that it was not.
    if (pending && pending.index === this.index && now - pending.at < TAP_GUARD_MS) {
      const was: Match = this.match;
      this.stack[this.index] = Match.from_json(JSON.parse(pending.match));
      this.clocks = Clocks.from_json(JSON.parse(pending.clocks));
      // Still the same shot clock: a number may replace the entry as before.
      if (pending.entry && pending.entry.match === was)
        this.shot_entry = { match: this.match, reds: pending.entry.reds };
      if (this.history_fix === was)
        this.history_fix = this.match;
      return true;
    }
    this.clocks.shot_release(now);
    this.shot_entry = null;
    if (this.clocks.shot_state === 'counting' && this.match.shot_clock_reset())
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
    return !this.clock_editing && !this.foul_pending && (phase === 'ready' || phase === 'play');
  }

  start_clock_edit(now: number): boolean {
    if (!this.can_edit_clock())
      return false;
    this.clock_edit = Math.ceil(this.clocks.frame_remaining(now) / 1000) * 1000;
    this.stop_clocks(now);
    this.save();
    return true;
  }

  private end_clock_edit(apply: boolean, now: number): void {
    if (apply)
      this.clocks.set_frame_remaining(this.clock_edit, now);
    this.clock_edit = null;
    this.resume_clocks(now);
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
    else if (action === Action.SHOT_UP)
      this.released = true;
    else if (steps[action])
      this.clock_edit = Math.min(FRAME_MS, Math.max(0, this.clock_edit + steps[action]));
  }

  // Touch input: tap a player to bring them to the table, or to pick the
  // blue ball winner.
  tap_player(pid: number, now: number): boolean {
    let changed: boolean;
    // Never touches the clocks: no confirming a foul by a click.
    if (this.clock_editing || this.resume_prompt || this.foul_pending)
      changed = false;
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

  // While a foul is pending, every action goes to it: up/down adjust, menu
  // (Esc) cancels, anything else confirms.
  private dispatch_foul(action: Action, now: number): boolean {
    if (action === Action.SHOT_UP) {
      // Release of a key held since before the foul.
      this.released = true;
      return true;
    }
    if (now < this.foul_guard_until && action !== Action.MENU)
      return true;

    switch (action) {
    case Action.UP:
      this.adjust_foul(1);
      return true;
    case Action.DOWN:
      this.adjust_foul(-1);
      return true;
    case Action.MENU:
      return this.cancel_foul(now);
    default:
      return this.confirm_foul(now);
    }
  }

  // Undo the foul that gave ball in hand, with any corrections made since.
  private undo_foul(now: number): boolean {
    if (!this.match.ball_in_hand || this.clocks.paused)
      return false;
    while (this.match.ball_in_hand && this.undo(now))
      ;
    return true;
  }

  // Something is waiting for an answer and takes every action.
  get modal(): boolean {
    return this.clock_editing || this.foul_pending || this.resume_prompt;
  }

  // Pause at once, but ask about a running shot clock before resuming.
  private pause_or_prompt(now: number): boolean {
    if (this.clocks.paused && this.clocks.shot_state === 'counting') {
      this.resume_prompt = true;
      return true;
    }
    return this.toggle_pause(now);
  }

  // Yes (Y or the shot button) resets the shot clock, no (N or pause) keeps it, menu
  // (Esc) stays paused.
  private dispatch_resume(action: Action, now: number): void {
    const yes: boolean = action === Action.REDO || action === Action.SHOT_DOWN;
    const no: boolean = action === Action.NO || action === Action.PAUSE;

    if (!yes && !no && action !== Action.MENU)
      return;
    this.resume_prompt = false;
    if (yes || no)
      this.toggle_pause(now);
    if (yes)
      this.clocks.restart_shot(now);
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

    if (this.resume_prompt) {
      this.dispatch_resume(action, now);
      this.save();
      return true;
    }

    if (this.foul_pending) {
      changed = this.dispatch_foul(action, now);
      this.save();
      return changed;
    }

    const points: number = add_points(action);
    if (points) {
      changed = this.shot_number(points);
      if (changed)
        this.save();
      return changed;
    }

    switch (action) {
    case Action.CLEAR:
      changed = this.clear_shot();
      break;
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
    case Action.FOUL:
      changed = this.start_foul(now);
      break;
    case Action.MENU:
      // Not consumed otherwise: the UI opens the menu.
      changed = this.undo_foul(now);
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
      changed = this.pause_or_prompt(now);
      break;
    default:
      // HELP is handled by the UI, OTHER means nothing here.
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
    if (this.pending_foul?.time) {
      shot_text = '0';
      shot_level = 'expired';
      shot_fraction = 0;
    }

    let banner: string = '';
    let banner_level: Level = 'none';
    let hint: string = '';

    let preview: number = -1;

    if (this.clock_editing) {
      banner = 'Set clock';
      banner_level = 'edit';
      hint = '↑ / ↓: seconds, ← / →: minutes, Enter: apply, Esc: cancel';
    } else if (this.resume_prompt) {
      banner = 'Reset shot clock?';
      banner_level = 'edit';
      hint = 'Y or Space: reset, N: keep, Esc: stay paused';
    } else if (this.pending_foul) {
      preview = this.pending_foul.pid;
      hint = `+${this.pending_foul.penalty} ${m.names[preview]} — ↑ / ↓: adjust, any key: confirm, Esc: cancel`;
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
      hint = 'Esc: undo foul';
    }

    return {
      names: [...m.names],
      scores: [...m.scores],
      striker: playing ? m.striker : -1,
      selected: m.phase === 'tie' ? this.tie_choice : -1,
      preview,
      shot_balls: { first: m.visits[m.striker].reduce((n, row) => n + row.length, 0), balls: [...m.balls] },
      history: m.visits.map(latest_visits),
      foul_title: this.pending_foul?.title ?? '',
      foul_penalty: this.pending_foul?.penalty ?? 0,
      phase: m.phase,
      winner: m.winner,
      paused: c.paused && !this.clock_editing && !this.foul_pending,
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

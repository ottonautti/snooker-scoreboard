// SPDX-License-Identifier: AGPL-3.0-or-later

// Abstract buttons the marker presses. Input devices (keyboard now, a remote
// control later) emit these; the controller decides what they mean in the
// current phase of the frame.
export enum Action {
  SHOT_DOWN = 'shot-down',     // hold: cue ball struck, balls running
  SHOT_UP = 'shot-up',         // release: table ready, reset shot clock, pass turn
  LEFT = 'left',               // left player (1) to the table; tie: select left
  RIGHT = 'right',             // right player (2) to the table; tie: select right
  UP = 'up',                   // striker +1; time foul: penalty +1
  DOWN = 'down',               // striker -1; time foul: penalty -1
  ADD_1 = 'add-1',             // striker +N, one action per ball value
  ADD_2 = 'add-2',
  ADD_3 = 'add-3',
  ADD_4 = 'add-4',
  ADD_5 = 'add-5',
  ADD_6 = 'add-6',
  ADD_7 = 'add-7',
  CLEAR = 'clear',             // take back the balls of the current shot
  ENTER = 'enter',             // OK: after time up end frame; tie: confirm winner
  TIME_FOUL = 'time-foul',     // start a time foul, confirmed by any other action
  FOUL = 'foul',               // foul on the last shot, confirmed like a time foul
  UNDO = 'undo',
  REDO = 'redo',
  PAUSE = 'pause',             // resuming asks whether to reset the shot clock
  NO = 'no',                   // answer; redo (Y) or the shot button is yes
  SET_CLOCK = 'set-clock',     // override the frame clock: arrows adjust, enter applies, menu cancels
  MENU = 'menu',               // foul: cancel; ball in hand: undo the foul
  HELP = 'help',
  OTHER = 'other',             // any other key; time foul: confirm
}

const ADD_ACTIONS: Action[] = [
  Action.ADD_1, Action.ADD_2, Action.ADD_3, Action.ADD_4, Action.ADD_5, Action.ADD_6, Action.ADD_7,
];

export function add_action(points: number): Action {
  return ADD_ACTIONS[points - 1];
}

// Points of an ADD_N action, or 0 for any other action.
export function add_points(action: Action): number {
  return ADD_ACTIONS.indexOf(action) + 1;
}

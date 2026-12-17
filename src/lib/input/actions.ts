// SPDX-License-Identifier: AGPL-3.0-or-later

// Abstract buttons the marker presses. Input devices (keyboard now, a remote
// control later) emit these; the controller decides what they mean in the
// current phase of the frame.
export enum Action {
  SHOT_DOWN = 'shot-down',     // hold: cue ball struck, balls running
  SHOT_UP = 'shot-up',         // release: table ready, reset shot clock
  LEFT = 'left',               // left player (1) to the table; tie: select left
  RIGHT = 'right',             // right player (2) to the table; tie: select right
  UP = 'up',                   // striker +1
  DOWN = 'down',               // striker -1
  ENTER = 'enter',             // OK: after time up end frame; tie: confirm winner
  TIME_FOUL = 'time-foul',     // opponent to the table with +5 and ball in hand
  UNDO = 'undo',
  REDO = 'redo',
  PAUSE = 'pause',
  MENU = 'menu',
  HELP = 'help',
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// WST Snooker Shoot Out timing and penalties.

// The frame lasts 10 minutes, counted from the break-off shot.
export const FRAME_MS: number = 10 * 60 * 1000;

// Shot clock is 15 s for the first half of the frame, 10 s after that.
export const HALF_MS: number = 5 * 60 * 1000;
export const SHOT_MS_FIRST: number = 15 * 1000;
export const SHOT_MS_SECOND: number = 10 * 1000;

// Penalty for running out the shot clock: 5, or the value of the ball on if
// higher. The marker adjusts it before confirming.
export const TIME_FOUL_POINTS: number = 5;
// Minimum penalty for any other foul.
export const MIN_FOUL_POINTS: number = 4;
export const MAX_FOUL_POINTS: number = 7;

// Number keys add up to this many points at once (the value of a ball).
export const MAX_ADD_POINTS: number = 7;

// A shot button hold shorter than this is an accidental tap and is ignored.
export const TAP_GUARD_MS: number = 500;

// Keys are ignored this long after the shot clock runs out, so that a press
// meant for the shot does not confirm the time foul.
export const TIME_FOUL_GUARD_MS: number = 500;

// Reds that can be entered for one shot, by pressing 1 repeatedly.
export const MAX_REDS_IN_SHOT: number = 3;

// Visits shown in the ball history of a player; the last one only partly.
export const SHOW_VISITS: number = 4;

// Display warnings.
export const SHOT_WARN_MS: number = 5 * 1000;
export const FRAME_WARN_MS: number = 60 * 1000;

export function shot_limit_ms(frame_elapsed_ms: number): number {
  return frame_elapsed_ms < HALF_MS ? SHOT_MS_FIRST : SHOT_MS_SECOND;
}

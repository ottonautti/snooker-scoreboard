// SPDX-License-Identifier: AGPL-3.0-or-later

// WST Snooker Shoot Out timing and penalties.

// The frame lasts 10 minutes, counted from the break-off shot.
export const FRAME_MS: number = 10 * 60 * 1000;

// Shot clock is 15 s for the first half of the frame, 10 s after that.
export const HALF_MS: number = 5 * 60 * 1000;
export const SHOT_MS_FIRST: number = 15 * 1000;
export const SHOT_MS_SECOND: number = 10 * 1000;

// Minimum penalty for running out the shot clock. If the ball on is worth more,
// the marker adds the difference by hand.
export const TIME_FOUL_POINTS: number = 5;

// A shot button hold shorter than this is an accidental tap and is ignored.
export const TAP_GUARD_MS: number = 500;

// Display warnings.
export const SHOT_WARN_MS: number = 5 * 1000;
export const FRAME_WARN_MS: number = 60 * 1000;

export function shot_limit_ms(frame_elapsed_ms: number): number {
  return frame_elapsed_ms < HALF_MS ? SHOT_MS_FIRST : SHOT_MS_SECOND;
}

Snooker Shoot Out Scoreboard
============================

A web scoreboard for snooker played under the WST Snooker Shoot Out format:
one ten-minute frame, a shot clock, and ball in hand after every foul.

It is built for a single marker who also referees, running the app on a laptop
that players read from several meters away: huge numbers, nothing else on the
screen, and keyboard control. Balls are not tracked; the marker respots them
and enters the points one at a time.

Forked from the `Groovescore`_ snooker scoreboard by Jani Nikula. Written in
TypeScript and `Svelte 5`_.

.. _Groovescore: https://github.com/groovescore/snooker-scoreboard

.. _Svelte 5: https://svelte.dev/

Rules
-----

* The frame lasts 10 minutes, counted from the break-off.
* Shot clock: 15 seconds per shot for the first 5 minutes, 10 seconds after.
* Running out the shot clock is a foul: 5 points, or the value of the ball on.
* Every foul gives the opponent ball in hand.
* A shot played before time runs out counts.
* Level scores are settled with a blue ball shoot-out, which the marker
  referees and then enters the winner.

Marking a frame
---------------

=================  ===========================================================
Key                Action
=================  ===========================================================
Space (hold)       Hold when the cue ball is struck, release when the table is
                   ready: the shot clock resets and, if no points were added,
                   the other player comes to the table. Holds under 0.5 s are
                   ignored as accidental taps. The first hold is the break-off
                   and starts the frame clock.
← / →              Bring the left or right player to the table. Before the
                   break-off this picks who breaks. Blue ball: select winner.
↑ / ↓              Add or remove a point for the player at the table.
1 – 7              Add that many points for the player at the table. A number
                   replaces one pressed just before it since the shot clock
                   was last reset: one shot, one ball (a fat finger). Reds are
                   the exception: pressing 1 again cycles 1, 2, 3 reds.
Backspace / 0      Take back the balls of the current shot, before the shot
                   clock resets.
F                  Foul on the last shot: both clocks stop, 4 points for the
                   other player. Adjust and confirm as for a time foul.
T                  Time foul. Starts by itself when the shot clock runs out:
                   +5 blinks in yellow below the opponent's score.
                   ↑ / ↓ adjust it (5 to 7, for the value of the ball on), any
                   other key confirms, Esc cancels. The opponent then comes to
                   the table with ball in hand.
Enter              After time up: end the frame. Blue ball: confirm winner.
Z / Y              Undo / redo scores and turns. The clocks are never rewound.
P                  Pause both clocks. Pressed again, asks whether to reset the
                   shot clock: Y or Space resets it, N keeps it, Esc stays paused.
C                  Set the frame clock, also after time up. Both clocks stop;
                   ↑ / ↓ change seconds (hold to run), ← / → minutes. Enter
                   applies, Esc cancels, and the clocks resume.
Esc                While *ball in hand* shows: undo the foul. Otherwise the
                   menu: pause, set frame clock, end frame now, new match,
                   full screen.
?                  Key help.
=================  ===========================================================

Points always go to the highlighted player, and the potted ball shows below the
score: number keys add a ball of that value, ↑ / ↓ step the value of the last one.
Resetting the shot clock moves the ball to the history below: one row per visit
with pots, the latest three and part of the fourth. Releasing Space keeps that player at
the table if they scored since the previous release. If the points of a pot were
forgotten and the turn passed, select the player again with ← or → and enter
them.

After a foul, press ``F`` at once, even while still holding Space. Both clocks
stop and the penalty blinks in yellow below the other player's score. ↑ / ↓
adjust it, any other key confirms, Esc cancels. The clocks then resume with a full shot clock, and
the board shows *ball in hand* until the next shot.

A frame in progress is saved in the browser and restored on reload.

Input goes through a small set of abstract actions (``src/lib/input``), so a
remote control can be added later without touching the game logic.

Development
-----------

::

  npm install
  npm run dev       # development server
  npm test          # unit tests (vitest)
  npm run check     # type check
  npm run build

License
-------

Free software, released under the `GNU Affero General Public License v3.0 or
later`_ (AGPL-3.0-or-later).

.. _GNU Affero General Public License v3.0 or later:
  https://spdx.org/licenses/AGPL-3.0-or-later.html

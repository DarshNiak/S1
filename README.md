https://darshniak.github.io/S1/
# Rooftop Sixer

Silly terrace cricket for phones, held upright. By RTE, Roof Top Entertainment. **This is a working prototype**: one player
against the computer, built to get the ball, the bat and the controls right before multiplayer.

## Play
- **Batting**: swipe where you want to hit, when the ring closes on the ball. Long swipe = in the air, short swipe = along
  the ground. Tap = block. Hitting with the line of the ball works best: wide ones to the right, leg-side ones to the left.
- **Bowling**: drag on the pitch to choose where it bounces, then flick the ball up. Faster flick = faster ball, less
  accurate. Bend the flick to swing it (Fast) or turn it (Spin). Bowl the same ball twice and the batter reads it.
- Over the wall = 6, into the wall = 4. Batters run on their own. A match is 2 overs each, 3 wickets.
- **Chill / Normal / Pro** change the bowling speed, the timing window and how safe the fielders' hands are.

- **Add your face** (menu): take a selfie or choose a photo, for you and for your batting partner. The game finds 468 points on the
  face (MediaPipe Face Landmarker, running on the phone; about 8 MB, fetched only when this screen is opened) and builds a
  head in that shape, with the photo as its skin and strands of hair in the person's colour (`src/face.ts`, `src/render/head.ts`). It blinks, winks, laughs and sulks. The photo stays in this browser; it is never uploaded.

## Work on it
`npm install`, then `npm run dev`; `npm test` checks the physics and plays whole matches; `npm run build` makes `dist/`.

- `src/sim/`: the match itself. Fixed 240 steps a second, seeded random numbers, no drawing. `ball.ts` (drag, swing, spin,
  bounce, walls), `delivery.ts`, `shot.ts`, `match.ts` (fielders, runs, wickets, computer players).
- `src/render/`: `stage.ts` (terrace, houses, sky), `people.ts` (the gang), `fx.ts`, `view.ts` (cameras, slow motion).
- `src/input.ts`, `src/audio.ts` (all sound is made in the browser), `src/ui.ts`, `src/jokes.ts`.

Add `?test` to the address to stop the clock and drive it from a script with `__tick(seconds)`.

## Publishing
As in Rooftop Acres: every push to `main` (or the working branch) runs `.github/workflows/deploy.yml`, which tests, builds
and puts the result on the `gh-pages` branch. GitHub Pages serves that branch.

## Next: up to 6 players, no server
The match takes only two messages, `BowlInput` and `ShotInput`, and the same seed and inputs always give the same match
(tested). So Rooftop Acres' phone-to-phone transport (Trystero / WebRTC, `src/net/transport.ts` there) can carry them.
There are six fielding characters, one per player. Faces are 468 points and a 384 px picture, small enough to send to friends' phones.

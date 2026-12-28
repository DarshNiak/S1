https://darshniak.github.io/S1/
# Rooftop Sixer

Silly terrace cricket for phones, held upright. By RTE, Roof Top Entertainment. Play against the computer, or up to six friends, each on
their own phone.

## Play
- **Batting**: swipe where you want to hit, when the ring closes on the ball. Long swipe = in the air, short swipe = along
  the ground. Tap = block. Direction counts: wide ones go right, straight ones straight, leg-side ones left (an arrow shows it, except on Pro). The wrong way means a weak hit or an edge.
- **Bowling**: drag on the pitch to choose where it bounces, then flick the ball up. Faster flick = faster ball, less
  accurate. Bend the flick to swing it (Fast) or turn it (Spin). Bowl the same ball twice and the batter reads it.
- Over the wall = 6, into the wall = 4. Batters run on their own. A match is 2 overs each, 3 wickets.
- **Chill / Normal / Pro** change the bowling speed, the timing window and how safe the fielders' hands are.
- **Running**: easy runs are taken for you. When one more would be close, a RUN! button shows: green is likely, amber is a gamble. The fielder
  throws at the stumps, and if the ball gets there first it's a run-out. Among friends the waiting batter decides, and leads the clock meanwhile.
- **Catching**: when your side bowls and the ball goes up high, tap when the ring closes. Among friends, the ones who aren't bowling take turns.
  The catcher's phone decides, and the others slow down very slightly to wait for it; if it is gone, the computer catches.

- **Add your face** (menu): take a selfie or choose a photo, for you and for your batting partner. The game finds 468 points on the
  face (MediaPipe Face Landmarker, running on the phone; about 8 MB, fetched only when this screen is opened) and builds a
  head in that shape, with the photo as its skin and strands of hair in the person's colour (`src/face.ts`, `src/render/head.ts`). It blinks, winks, laughs and sulks. It stays on this phone unless you join a room with friends: then it goes straight to their phones, never to a server.

## Tournaments
- **Terrace Cup** (`src/cup.ts`): one match against each of three computer teams of different strength, a points table (win 2, tie 1, then run
  difference), and a final for the best two. Kept on the phone.
- **With friends**: the host picks best of 3 or 5. The host's phone adds up wins, runs, wickets and catches and sends the table to everybody, so it
  survives a change of host. A player's points: runs + 10 per wicket + 5 per catch.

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

## Up to 6 players, no server
**Play with friends** makes a room with a 5-letter code, an invitation link and a QR code on the host's screen. Phones talk straight to each other over
WebRTC (Trystero, as in Rooftop Acres; `src/net/transport.ts`). `src/net/room.ts` does the rest:

- Two teams of up to three; batter and bowler change every 2 balls. An empty team is played by the computer.
- Every phone runs the whole match. The batter's phone leads each ball, so a swipe is never late; the others follow just
  behind it. At each new ball the host's phone sends the score and the dice, so a phone that slipped or came back is put right.
- **Faces**: the list of players carries a fingerprint of each face. A phone that misses one asks its owner, or the host when
  those two phones can't reach each other. About 60 kB each, kept only until the room closes.
- If a phone goes quiet the computer plays its turns until it is back; if it was the host, the next player takes over.
- Without a relay server a few strict networks can't connect. `?local` connects tabs of one browser instead, for testing.

**Same Wi-Fi, no internet** connects phones on one Wi-Fi or hotspot with nothing in between (`src/net/lan.ts`): the friend scans the host's
QR code, then the host scans the friend's. The host introduces each newcomer to the others. `src/sw.js` keeps the game on the phone, so it opens
offline once it has been opened with internet. The room shows each player's ping.

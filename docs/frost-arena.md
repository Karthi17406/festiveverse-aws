# Frost Arena

## Challenge Mode

Open **Menu → Activities → Frost Arena** in a celebration room. Free play has independent attempts, pause, restart and room bests. The host can select **Invite to** on a game to open Challenge Mode.

- **Friendly Stakes** proposes 1–100 virtual Snow Coins. A single winner receives the stated bonus once. No player pays, no money moves and there is no redemption or payment interface. Ties pay nothing pending a tie-breaker.
- **Truth or Dare** asks each player to choose a prompt type before agreeing. The sole winner can send each other competitor one prompt of up to 100 characters. Recipients can skip at any time after results or mark an assigned prompt complete in the Arena or call. Starting a new challenge replaces the previous results and prompts.

The invitation lasts two minutes. Everyone can see replies. At least two members must explicitly accept before the host can start. The three-second countdown precedes a shared 90-second round. Declining or leaving an invitation unanswered keeps a member out of the attempt list. Spectators can see standings. Leaving the panel or switching to practice does not pause competition time.

## Scoring

- **Tower Stack** awards one point per successful placement. Tap or press Space to drop.
- **Dart Challenge (Arrow)** awards 100, 75, 50, 25 or zero per throw. Tap or press Space when the dart aligns with the target. Each player has five throws.
- **Frost Racers** uses the same sequence of snowflake gates for everyone in a round. Steer with the left and right buttons or arrow keys. Each correct gate adds 25 metres. A wrong lane or expired gate ends the run. Gate times decrease from 3.2 seconds to 1.05 seconds.

The highest current attempt score wins. Room bests are informational. A host can offer tied leaders another round with fresh consent and attempts. Eliminated players retain their scores and round in the rankings. **Play Again** opens fresh consent with the same terms. **New Challenge** reopens setup. Use **Return to Frost Arena** to change games.

## Integration

The authenticated room activity endpoint dispatches frost actions. Each room stores its latest challenge UUID, terms, consent, attempts, results and prompts. Conditional writes prevent simultaneous updates from overwriting each other. WebSocket broadcasts share room revisions. The server validates membership, host powers, attempt IDs, step sequence and timing. It computes scores from actions. Inputs are client supplied, so automated play remains possible. Late dart inputs outside the timing allowance use server time. A connected client requests deadline settlement. If everyone disconnects, settlement resumes on return.

The existing LiveKit call stays mounted when minimized and expands on results. The optional preview uses the existing camera stream. Member profiles load separately from score broadcasts. Missing photos use a coat-coloured initial.

## Cloud configuration

Local play uses the existing room store. For a future AWS release, use the existing Cognito identity, API Gateway REST and WebSocket routes, Lambda and DynamoDB room records described in [connected development](../infra/CONNECTED.md). Use the existing VITE_BACKEND, VITE_ROOM_API and VITE_ROOM_SOCKET settings and Cognito configuration. The local packaging script includes the arena rules and physics. No additional table, subscription, infrastructure stack or browser AWS credentials are required. The AWS adapter does not enable the local LiveKit service. Validate authenticated WebSocket delivery, room payload sizes, latency and media separately before any cloud release.

## Verification

Run `npm test --prefix backend` and `npm run build`. With Chrome and LiveKit Server installed, `npm run test:frost` starts a disposable local server and five authenticated browser contexts. The scenario exercises Stack practice, mobile Arrow, Friendly Stakes, call audio and camera continuity, re-entry, Frost Racers, consent, spectating, Truth or Dare prompts, a Stack tie-breaker and replay. The browser uses simulated media. Physical devices and deployed AWS services require separate verification.

## Festive Treasure Hunt

Signed-in players earn 10 permanent XP per unique find, up to 50 each UTC day. The gem in the village opens the journal. Walk to a glowing collectible and press E or tap Collect. The profile shows daily discoveries, lifetime count, title and current bonus allowance. Edit the level thresholds in `backend/hunt.mjs` and the paired spawn sites in `backend/huntSites.mjs`.

The room service reads XP at the start of practice or official launch. Tie-breakers preserve that launch snapshot. A completed attempt adds the smaller of lifetime XP divided by ten and raw score divided by ten, rounded down. For example, 150 XP and 200 raw points produce 215 points. Racer distance and tower height use raw gameplay values. The room retains the latest attempts and best scores. Real-money challenges remain disabled. Any future real-world stakes mode must set the server-side exclusion flag before settlement.

The existing room table stores a revisioned `hunt:<account ID>` record with lifetime totals and up to 366 UTC dates of receipts. The server checks the sequence, elapsed movement budget, fresh position and collection radius. Movement samples come from clients, so these checks cannot prove the route taken between samples. Rebuild the rooms Lambda with `sh scripts/package-rooms.sh` and release it together with the updated frontend. No new DynamoDB indexes or permissions are needed.

Run `npm --prefix backend test` for progression and scoring, `FV_HUNT_TEST=1 npm run test:local` for the signed-in collection and reload flow, and `FV_WORLD_TEST=1 npm run test:local` for village pathfinding and movement. The browser checks use local Chrome and disposable storage.

## Watching live

A room member starting a game appears in **Live Activity**. Open it from Participants or the Live button. Notifications disappear after ten seconds. Choose **Watch Live** to open a floating viewer, use its radio icon to switch games, or minimize it to a score strip. Full screen and picture-in-picture are in-app layouts. Closing the viewer leaves the call and your current activity intact.

Players can clear **Room members can watch** or select **Mute reactions** in Frost Arena or Snowflake Sprint. Preferences belong to the current room membership. Leaderboards remain visible. Starting a game with sharing disabled sends no live invitation.

The rooms WebSocket carries an authenticated watch selection bound to the room, player, game and attempt UUID. Server snapshots include detailed state only for the owner and subscribed viewers. The viewer reuses game rendering with input disabled. No screens, microphones or cameras are captured. Tower and arrow positions use server timing and the same physics as the player. Frost Racers uses the existing two-lane sled and snowflake gates. Gate speed represents the 25-metre interval divided by the gate deadline. Snowflake Sprint retains its separate timed hit and Snow Coin scoring.

Run `FV_LIVE_TEST=1 npm run test:frost` for five authenticated local accounts with Chrome, simulated audio/video devices and LiveKit. Run `npm --prefix backend test` for subscription permissions, room isolation, disconnects, reactions and score checks. Rebuild the room Lambda using `sh scripts/package-rooms.sh` before deploying the web client. The existing WebSocket default route and room table handle live sessions. Validate cloud message sizes and end-to-end latency in staging.

# FestiveVerse local audit

The repository has a Phase 4 section and earlier captures, but no canonical eight-phase specification. The eight rows below group the requested work for tracking. They describe the initial checkout and the new local behavior separately.

| Phase | At audit | Current local behavior | Remaining verification or scope |
| --- | --- | --- | --- |
| 1. Entry and atmosphere | Complete. Intro canvas, progress, weather, sound and entry in src/intro | Preserved | No offline asset cache |
| 2. Exploration | Complete. World geometry, materials, wind, player, orbit, collision, minimap and settings in src/world and Hud | Preserved. Dances animate the rig without writing to the camera | Cross-device performance |
| 3. Identity and avatars | Partial. Auth forms, Cognito adapter, one original rig, four coat choices, guests | SQLite accounts, login, session restoration, reset and logout. Preview and guest mode remain available | Local email addresses are identifiers. There is no real email delivery |
| 4. Private multiplayer | Partial. Lambda logic, DynamoDB adapter and remote renderers existed. Tests intercepted transport. No local server, chat or working calls | Five-player rooms, invitations, chat, presence, interpolated movement, reconnect, local WebRTC signaling and call controls | Physical-device audio and video, network interruption and sustained five-player playtest |
| 5. WonderGift | Missing. Empty gift bag and marked destination | Send one of three keepsakes to a room member. Recipient can unwrap once for three coins | Gifts are room-visible and have no monetary value |
| 6. Aurora Club | Missing. Destination and existing ambient soundtrack | Choose a timed twirl, bounce or sway replicated to room members. Existing local music control remains independent | No synchronized music transport |
| 7. Frost Arena and Frost Rewards | Missing. Arena sign and static coin count | Shared 20-second Snowflake Sprint, scoreboard, personal best, daily bonus and three collectible badges. Scores and rewards are server-checked and scoped to the room | Single game mode. No cross-room economy |
| 8. Christmas Experiences | Missing. Plaza and destination prompts | Room wish wall and collective ornament board. First wish and first decoration grant five coins each | Board decorations appear in the panel. The 3D landscape is unchanged |

## Architecture

- React screens use src/auth/service.ts to select local HTTP authentication or the preserved external identity adapter. A persistent HttpOnly cookie restores a session and short-lived access credentials stay in memory. Local accounts use salted scrypt hashes. The server stores token digests and invalidates older sessions on reset.
- Vite dev and preview mount backend/local.mjs on the same origin. It authenticates requests, resolves users and supplies the WebSocket transport. There is no second port, shared secret, or external service to configure. The integration is for local testing on loopback. Do not publish the Vite development server.
- backend/rooms.mjs owns membership, invites, one-use socket tickets, presence, delivery and room revisions. backend/activities.mjs applies actions against the same versioned record. SQLite in backend/storage.mjs and the existing remote database adapter in backend/index.mjs implement get, take and conditional put. Membership, scores and redemption checks run on the server. Movement is client-reported.
- src/rooms holds the roster, transport hook, remote rigs, activities, dances and call controls. Local group calls use WebRTC peer connections with no external ICE servers. The socket only forwards signaling to authenticated room members. Calls require permission and compatible network paths. Camera capture targets 480 × 270 at 15 fps. Hiding tiles keeps audio active.
- Room state expires after 24 hours. Presence times out after 45 seconds. A joining player may reclaim an inactive slot after two minutes. Leaving a room transfers host to the next member. Use the lobby to resume an active membership after reloading. Membership and rewards are tied to the local user ID. Rejoining the same room with the same account retains rewards. Local accounts survive a restart.
- Legacy infrastructure, packaging scripts, generated avatar source, original visual assets, documentation and browser fixtures are preserved. The infrastructure documents are optional future reference. The local workflow does not require them. Later migration needs identity mapping, storage size limits for room history, separate private gift data, rate limits, real device testing and a hosted media adapter.

## Recommended next milestone

Run a five-person local playtest through an entire room lifecycle. Check late joins, background tabs, reconnect during the sprint, receipt of a gift after rejoining, camera permission denial, simultaneous talking and mic mute, then host departure. Record device performance and usability before adding content or external infrastructure.

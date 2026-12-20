# Phase 9B · Local celebration calls

## Start on macOS

Use Node 24 or later, npm, Chrome and Homebrew. Run these commands in the repository root.

```sh
brew install livekit
npm ci
npm ci --prefix backend
npm run celebrate
```

Open http://127.0.0.1:5190. Alternatively, `npm run dev` starts the same local meeting stack on http://127.0.0.1:5173 with signaling on 7890, TCP on 7891 and UDP on 7892. **Use the same app port for everyone.** The two launchers run independent media servers. The default dev command respects an externally configured LiveKit URL, mesh mode and AWS mode. Without the LiveKit executable it warns and starts the UI only.

For `npm run celebrate`, the launcher starts the SQLite-backed Vite app and an independent LiveKit SFU. It generates a new signing key and secret in memory on every run, writes the SFU config in a temporary directory with owner-only file permissions, and removes the config on normal exit. Stop both processes with Ctrl+C. LiveKit must be on PATH and ports 5190, 7880, 7881 and 7882 must be free. The launcher binds to loopback. It does not contact a hosted video service.

## Invite and join

1. Enter with a local account, choose a coat, and press Continue. The profile remembers the last saved coat. Create a private room.
2. Copy the invitation into a different browser profile on this machine. Keep the link private. Sign in or register in the invited window, select a coat and press Join Private Room. The fragment fills in the invitation. A 24-character room code also works.
3. Camera and mic start off. Use the two buttons to preview the camera and see the mic level. Test speakers plays a soft tone. Join Celebration works with both devices off. Grants are requested on demand. Use headphones to prevent feedback.
4. The host can mute another published microphone and rotate or revoke invitations. Other participants can unmute themselves. Joining or leaving the call is separate from room membership. Open Participants for invitations, removal, locking and End meeting for everyone. Ending the LiveKit session preserves memberships and allows a new call. Pin a tile to enlarge it and unpin to restore the grid. The timer shows your time in the call. Explore village keeps the conference active. Expand returns to the full call. Hide collapses video while preserving audio. Leaving the call stops local capture.
5. Room chat is also visible in the village. It retains the most recent 30 messages. Invites last one hour or until room expiry, whichever comes first. Renewing invalidates both the old link and code. Revocation prevents new admissions. Existing members stay in the room. Rooms last 24 hours. After leaving a meeting or refreshing, use a valid invitation link or code to rejoin. Pre-migration invitations based on internal IDs are invalid.

## Configuration

For a separately managed local LiveKit server set the following in ignored .env.local, then restart npm run dev. The one-command launcher provides these values itself.

| Variable | Usage |
| --- | --- |
| VITE_BACKEND | local |
| VITE_MEDIA_PROVIDER | livekit by default. mesh explicitly opts into the prior village peer-call interface for compatibility |
| LIVEKIT_URL | ws://127.0.0.1:7880 for local signaling. The server derives its management HTTP endpoint from this address |
| LIVEKIT_API_KEY | Server-side key identifier matching your SFU configuration |
| LIVEKIT_API_SECRET | Server-side signing secret matching that key. Never prefix signing credentials with VITE_ |
| FV_DATABASE | Optional SQLite path outside the web root. Use :memory: for disposable data |

The browser requests media through the same authenticated local HTTP service as the village. backend/livekit.mjs creates a single media room per private room and limits it to 16 participants (host plus 15 friends). The service verifies membership and signs a room-specific, non-admin grant valid for initial admission for up to 60 seconds. Camera, microphone and screen video are permitted. Screen audio is disabled. Room chat stays on the application socket. The browser receives a participant grant and URL. Keep tokens and invitation links out of logs. LiveKit reconnects signaling automatically while able. After a terminal disconnect rejoin from the lobby. Token expiry alone does not terminate a connected participant. The server checks tracked grants every ten seconds for membership and session loss. Grant tracking is process-local and best effort. A production design needs durable revocation and session reconciliation, request quotas and token replay protection.

## Signaling and ICE

The signed-in client calls `POST /local/rooms` with operation `media` and the internal room code. The backend verifies the session and membership. Operations `mute`, `muteAll` and `endMeeting` require the host. The app socket at `/local/socket` carries room state and chat. LiveKit manages SDP, ICE, subscriptions and reconnects over its own signaling connection under `/rtc`. A lobby presence indicator only reflects app connectivity.

Loopback testing needs no public relay. For a separately hosted SFU use a reachable `wss://` URL, TLS, public media routing and configure `rtc.stun_servers` and either `rtc.turn_servers` or embedded TURN in the SFU configuration. The SDK takes the ICE servers from signaling. Keep relay secrets on the server. See the [LiveKit configuration sample](https://github.com/livekit/livekit/blob/master/config-sample.yaml). Validate relay candidates and bidirectional audio from restrictive networks before rollout.

## Local checks

```sh
npm run build
npm test --prefix backend
npm run test:local
npm run test:photos # includes the two-account meeting checks on 5290
# In another terminal while FV_DATABASE=:memory: npm run celebrate is running
node scripts/sfu-browser.mjs
node scripts/sfu-browser.mjs --sync
```

The SFU checks refuse to register accounts on persistent storage. Start the test server with `FV_DATABASE=:memory: npm run celebrate`. Stop the test server afterwards and run `npm run celebrate` normally to use your saved accounts. The Chrome checks use generated media, independent browser contexts and a real local LiveKit server. The sync diagnostic sends synthetic light and tone pulses and compares their decoded onsets in the receiving browser. It does not measure actual speaker and display latency. For physical validation use two independent devices, speak and clap in view, switch devices, deny microphone and camera separately, disconnect and restore the network, and verify capture indicators turn off on leave.

## Internet boundary

Localhost invitations work only on the same computer. Do not expose Vite or the development SFU. A future cross-network test needs a reachable HTTPS application, protected backend, secure WebSocket signaling, correctly advertised media ports, TLS and suitable TURN relay support. Validate on separate networks before claiming internet calling. See [LiveKit local setup](https://docs.livekit.io/transport/self-hosting/local/), [deployment](https://docs.livekit.io/transport/self-hosting/deployment/) and [firewall guidance](https://docs.livekit.io/transport/self-hosting/ports-firewall/).

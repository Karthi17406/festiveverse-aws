# FestiveVerse

FestiveVerse is a multiplayer Christmas village you can explore in your browser. Walk from the snowy entrance to the plaza, hunt for hidden treasures, or invite friends to a private celebration for games, music and Secret Santa.

![FestiveVerse village plaza](docs/phase4/plaza.png)

## Run locally

Use **Node.js 24 or later** with npm. The local server uses Node’s built-in SQLite. You can explore and host rooms without an AWS account or an environment file.

From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173/) or the URL printed in the terminal. Choose **Look around as guest** for a solo tour. Create a local account to save progress and play with friends.

If the terminal says LiveKit is missing, you can keep playing. [Video calls](#video-calls) require a media server.

## Explore the village

| Action | Control |
| --- | --- |
| Walk | WASD or arrow keys |
| Run | Hold Shift while moving |
| Jump | Space |
| Orbit the camera | Drag |
| Zoom | Scroll |
| Interact with a nearby destination | E |
| Close a panel | Escape |

The map stays north-up. Its marker points in the direction your avatar faces. Open the book icon for a key to the numbered destinations.

**Try the daily hunt.** Sign in and open **Menu → Festive Treasure Hunt**. Explore until a **Collect** prompt appears. Each of the five treasures earns 10 XP, and a new hunt starts at midnight UTC.

## Play together on one computer

1. Create a test account, choose a coat and create a private room. Copy the invitation link.
2. Open the link in a separate browser profile or private window. Register a second account and select **Join Private Room**. The link fills in the code.
3. Choose **Enter Village** in both profiles. Open **Menu → Activities** to find shared activities and chat.
4. Return to **Menu → Celebration lobby** to copy another invite, leave the room or sign out.

Localhost links only work on the computer running the server. Keep both players on the same host and port.

| Activity | What to try |
| --- | --- |
| [WonderGift](docs/developer-notes.md#festiveverse-profiles-and-wondergift) | Build a wishlist, reserve gifts privately or host a Secret Santa draw with at least two volunteers. No payments are processed. |
| [Frost Arena](docs/frost-arena.md) | Practise in free play or invite friends to a challenge with virtual Snow Coins or Truth or Dare. |
| [Aurora Club](docs/aurora.md) | Queue songs on a shared playlist, hand DJ controls to a friend and dance together. |
| [Group photos](docs/photos.md) | Take an Aurora group photo and revisit it in private Memories. |
| [My Clubs](docs/clubs.md) | Create a persistent private club for your group. |

### Video calls

On macOS with Homebrew, run `brew install livekit`, then restart `npm run dev`. The default launcher detects `livekit-server` on your PATH and starts it alongside the app. Choose **Join Celebration** in the room lobby.

You can also run `npm run celebrate` on [port 5190](http://127.0.0.1:5190/). The two launchers start independent media servers. Everyone in a call must use the same launcher and port. See the [call setup and troubleshooting guide](docs/video.md).

## Development

The client uses React, TypeScript, Three.js, React Three Fiber and Zustand. Vite serves the local API and WebSockets alongside the client. A static copy of `dist/` alone cannot serve multiplayer rooms or accounts.

- [src/world](src/world/) contains terrain, village geometry, movement and camera controls.
- [src/hunt](src/hunt/), [src/arena](src/arena/) and [src/rooms](src/rooms/) contain the treasure hunt, games and celebration UI.
- [backend](backend/) contains SQLite storage, sessions, room logic and tests.
- [scripts](scripts/) contains launchers, browser checks and the avatar exporter.

### Local data

Accounts and progress persist in `~/.festiveverse/local.sqlite`. Set `FV_DATABASE` to a path outside the web root to change it. For a disposable session, run `FV_DATABASE=:memory: npm run dev` in a macOS or Linux shell. That session’s data disappears when the server stops.

Use test credentials. Local password reset codes appear in the server terminal and expire after ten minutes. See [authentication](docs/authentication.md) for session details.

### Build and test

Run commands from the repository root. Browser tests require Chrome.

| Command | Purpose |
| --- | --- |
| `npm run lint` | Check client, backend and script sources. |
| `npm run build` | Type-check the project and build the client into `dist/`. |
| `npm run preview` | Serve the built client with the local backend after a build. |
| `npm ci --prefix backend` | Install the additional dependencies before the first backend test run. |
| `npm test --prefix backend` | Run the backend tests. |
| `npm run test:local` | Start a temporary in-memory server and run browser integration tests. |
| `npm test` | Check village navigation, camera and graphics with the dev server running on port 5173. |
| `npm run test:photos`, `npm run test:frost`, `npm run test:wonder` | Run call-based scenarios with Chrome and LiveKit Server. |

### Further reading

- [Developer notes](docs/developer-notes.md) cover world generation, asset credits, browser checks, profiles and gift privacy.
- [Local architecture and audit](docs/local-audit.md) describes how the local services fit together.
- [AWS readiness report](docs/aws-readiness.md) lists the outstanding blockers for public deployment. See [infrastructure setup](infra/README.md) for the cloud adapters.

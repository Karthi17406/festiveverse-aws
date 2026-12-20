# FestiveVerse

See the [AWS readiness report and hosted deployment checklist](docs/aws-readiness.md) for the full application hosting candidate and activation blockers.

[Take an Aurora group photo or open private Memories](docs/photos.md).

For the shared playlist, dance floor and room video call, see [Aurora Club](docs/aurora.md).

For persistent local private clubs, open **My Clubs** after sign-in. See [Clubs, media, tests and cloud limitations](docs/clubs.md).

Install LiveKit for calls. Use **npm run dev** on port 5173 or **npm run celebrate** on port 5190. Everyone in a call must use the same port. See [Phase 9B setup, invitations and tests](docs/video.md).

Use Node 24+ with built-in SQLite. Run `npm ci` and `npm run dev -- --host 127.0.0.1`. Enter the village at http://127.0.0.1:5173/. Run `npm run build` for strict type checking and the production bundle. With the development server on port 5173 and Chrome installed, `npm test` runs a Playwright smoke test and saves viewport captures in /tmp.

## Exploring

Use WASD or arrows, Shift to run, Space to jump, drag to orbit, and scroll to zoom. E opens nearby information. Escape closes the panel. The book icon explains the map numbers. The map is north-up. The marker shows the avatar's direction independently of the camera.

## Play together locally

No cloud account, credentials or configuration file is needed. The Vite process also serves the local API and WebSockets. The static bundle alone has no backend. After building, use `npm run preview` to exercise the built client locally.

1. Open the printed localhost URL. Enter and choose Look around as guest for solo play. For multiplayer, create a test account, select a coat and continue. Use distinct test credentials. Password reset codes appear only in the server terminal and expire in ten minutes.
2. Create a private room and copy its invitation. Open it in a separate browser profile or private window on this computer. Register another account and press Join Private Room. The link fills the invitation code. Localhost invitations do not reach other computers.
3. Enter Village in each profile. Menu → Activities opens WonderGift, Aurora Club, Frost Arena, Frost Rewards, Christmas Experiences and chat. E opens the corresponding activity at marked destinations. Use Join Celebration from the room lobby for the LiveKit call. The village remains available during calls. Use headphones.
4. Use Menu → Celebration lobby to copy an invite, leave or sign out. After reopening the site, continue from your saved outfit. After leaving a meeting or refreshing, use a valid invitation link or code to rejoin.

### Sessions

Local registration signs you in automatically. The browser stores a persistent HttpOnly, SameSite=Strict cookie. The server checks its digest, absolute deadline and account revision before restoring the profile. Set `FV_SESSION_SECONDS` (default 2592000) and `FV_ACCESS_SECONDS` (default 900) before starting Vite. Access credentials stay in memory and renew within the original deadline. The API requires same-origin POST requests and checks the session again on protected operations. Storage events announce account changes without carrying credentials. Local accounts have no email delivery or verification.

Use HTTPS and `FV_SECURE_COOKIE=true` for TLS environments. Production NODE_ENV enforces Secure and the __Host- prefix. The local Vite server is for development only. Use the same host and a persistent browser profile. Clearing cookies or using disposable storage ends persistence. Pre-upgrade tab tokens require one new sign-in.

Run `node scripts/session-browser.mjs` for Chrome restart, renewal, CSRF and multiple-account tests on disposable data. The optional Cognito adapter uses Amplify browser storage. See [Cognito setup](infra/README.md) for cloud requirements.

Storage defaults to `~/.festiveverse/local.sqlite`. Set FV_DATABASE outside the web root for a different file or use `:memory:` for disposable data. The default VITE_BACKEND is local. See [local audit and architecture](docs/local-audit.md).

For a local browser integration test with Chrome installed, run `npm run test:local`. It starts a temporary in-memory instance. Backend tests use `npm ci --prefix backend` once and `npm test --prefix backend`. The extra dependencies are for testing preserved adapters. No service credentials are used.

## Asset provenance

- Robin is an original skinned mesh and animation set. Regenerate public/robin.glb with `node scripts/avatar.mjs`. The exporter uses Node's Blob implementation and Three.js. Each clothing panel is weighted to its controlling bone.
- Geometry, signage, particles, noise textures, lighting shaders, bell melody, and wind noise are generated locally. No models or textures were extracted from the reference.
- Mountains of Christmas, Alegreya, Fredoka and Manrope are bundled via Fontsource under the SIL Open Font License. Interface icons come from lucide-react. See the installed packages for license notices.

## World structure

The road and terrain functions, destinations and collision volumes are in src/world/layout.ts. Terrain and forest LOD are built in terrain.ts. Village geometry and signage are in village.ts. Explorer.tsx drives the loaded character, smoke and adaptive resolution. player.ts publishes the local pose and activity through Zustand. camera.ts maintains an independent orbit and tests sight lines against collision volumes. All distances are in world units, approximately metres.

## Winter landscape

The village sits on an island roughly 1.9 km across. Traversal ends at the visible shore. Two wooden bridges cross channels on the east and west roads. A winding inner route links Holly Market, Orchard Lane and Lantern Row. Seven destinations sit on a 240 m ring around the plaza. The 26 m fir is surrounded by timber cottages and the entrance is 59 m south of the plaza. Beyond the playable area, three separate noise-generated ranges extend to 8.14 km from the origin. The outer scenery is visual only.

Terrain tiles use one-, four- and eleven-metre spacing. Collision and footprint heights follow the two triangles in each walkable cell. Instanced evergreen cards use a locally generated alpha texture and switch detail with distance. The closest fir trees also use three-dimensional branches. The directional shadow map is static and concentrated on the village centre. Avatar contact shadows and lantern glow are approximations. Footprints reuse a pool of 96 decals.

### External materials

- [Snow 02](https://polyhaven.com/a/snow_02) from Poly Haven supplies the snow surface.
- [Wood Table 001](https://polyhaven.com/a/wood_table_001) from Poly Haven supplies the timber wall grain.
- Both sets use the original 1K JPEG diffuse, OpenGL normal and roughness maps under [CC0](https://polyhaven.com/license). The six files are stored in public/textures. JPEG reduces disk and transfer size. The maps decode to ordinary GPU textures.

The procedural scenery, shaders, boot print pattern and avatar source are in this repository. No reference-game models, imagery or code are shipped.

### Browser verification

Run `npm test` with Vite on port 5173. The script uses Chrome at a 1000 × 600 CSS viewport for the travel sample, evaluates animation-frame intervals, and checks routes using a 1 m grid. It also exercises the third-person camera, movement, terrain height, minimap translation, location prompts and graphics selectors. Set `VIEWS_ONLY=1` to capture just the landing page and compass views. Capture paths are under /tmp. Reference captures are in docs/views.


## Phase 4

The intro uses an original canvas illustration and animation based on the supplied screenshot. It uses the screenshot’s title and subtitle while keeping FestiveVerse as the application name. The percentage eases toward the asset loader progress. Browser installation depends on support for the web app manifest and installation prompt. There is no offline cache.

Click the sound caption to enable playback. Settings has independent Music and Wind & water volume sliders. All sounds are synthesized locally with Web Audio.

With Vite running on 127.0.0.1:5173, run these checks from the project root.

- `node scripts/check-camera.mjs` runs controller regression checks with Node 24+.
- `node scripts/orbit-browser.mjs` measures radius and FOV during two 30-second continuous rotations and exercises input and collision recovery in Chrome.
- `npm test` walks from the entrance to the plaza, crosses the east bridge, visits Frost Arena and tests the slopes. It checks both audio range endpoints and all graphics settings.
- `node scripts/phase4-views.mjs` captures the intro and additional viewpoints in docs/phase4. It moves the test avatar to the vicinity of each district and distant landscape in the test browser only, then walks forward with normal input. These screenshots do not demonstrate continuous travel between the test positions.

## FestiveVerse profiles and WonderGift

Create a local account with a display name, username, avatar color, visibility, email and password. A profile photo and bio are optional. Usernames are case-insensitive and use 3–40 ASCII letters, digits or underscores. Sign in by email. Existing accounts keep their IDs and chosen handles. If you signed up before usernames existed, finish your FestiveVerse profile at the next sign-in. Saving a handle updates the existing profile or creates the missing row for your authenticated ID. WonderGift has no separate signup. Your existing wishlist stays linked to the same account. Sessions persist for up to 30 days in the same browser profile. Signing out revokes the session across tabs.

Select your name on the outfit or lobby screen, or use the profile button or Menu → My profile in the village. To browse gifts, open Menu → My wishlist or press E at WonderGift (map 3). Friends → My profile → Edit profile lets you update your picture, display name, username, avatar color, bio and privacy. A colored initial appears until you upload a photo. The signup form defaults to public and offers a private option. All follows take effect immediately. Public wishes are discoverable by signed-in players. With **Use profile privacy**, private wishes stay hidden in shared rooms unless the owner shares with an approved follower or accepts a Secret Santa draw. The owner can stop sharing there. Switching to private retains access for existing followers. Unfollowing a private profile removes access.

**SQLite migration.** Only active, complete registrations with a chosen username appear in discovery, follower counts, connection lists and activity. Joining a room creates no profile. Startup validates the account ID index and creates connection-local SQLite views for eligible accounts and relationships. It also adds the profile picture field and a trigram FTS5 search index with triggers for profile changes. Existing profile creation dates reflect the original profile migration. Older pending follows count as connections without private access. The existing unique username constraint, normalized email record keys and unique follow pairs are reused. Follower counts come directly from the connections. New accounts and profiles are inserted together in a transaction.

**Local settings.** No new environment variables are required. Use the default local backend or set `VITE_BACKEND=local`. The SQLite file defaults to `~/.festiveverse/local.sqlite`. Set `FV_DATABASE` to override it. Use `:memory:` only for disposable tests. The cloud sign-up adapter remains separate.

Use Friends to search by username or display name. Select a profile to see its connections and wishes. Activity shows recent changes from followed accounts. Notifications has optional alerts and read controls. Room sockets prompt authorized refreshes. Without a room, updates refresh on focus and periodically.

**My Wishlist** supports product photos, prices, currencies, links, descriptions, priority and pausing picks. JPEG, PNG and WebP uploads up to 8 MB are cropped locally to 180 px square JPEG thumbnails. Select **Wishlist visibility** to use profile privacy, restrict access to yourself, followers or current room members, or make the wishlist public to signed-in users. Private profiles require approval for follower access. Choosing Private overrides existing follower grants.

**Picked Gifts** holds your reservations across sessions. Confirm **Pick Gift** to reserve. Mark purchases and cancel before giving, or use **Mark as Given** after sending a gift. This is your report, not proof of delivery. A purchase or reservation is invisible to the recipient. Opt in to send a sealed note if you want to reveal your name. The original wrapping and greeting tools are available under Friends’ Wishes and Messages. Existing timed reservations keep their expiry. New picks remain until cancellation, deletion of the wish or completion. Subsequent changes to a wishlist do not rewrite the saved product snapshot.

**During calls**, click the gift icon on a participant or choose WonderGift. Browse authorized lists in Free Gift Exchange. For **Secret Santa**, the room host sets a budget per giver and currency. At least two participants must opt in before the host draws. Each participant grants one assigned giver access to their private list until the event closes or room membership ends. The server shuffles accepted members into a cycle and returns only your match. The budget counts all of your active and completed event picks in that currency. Cancellation releases the amount. The host can end the exchange. Existing picks stay in the giver’s history. The exchange shares the room lifetime. No payment processing is involved.

The local `POST /local/auth` operations include availability, register, session and authenticated completeProfile. Registration rechecks username uniqueness inside the transaction. Profile completion derives the account ID from the session. The authenticated local POST /local/rooms operation wonder supports read (search, visit, limit), profile, follow, unfollow, share, seen, preferences, add, edit, move, delete, visibility, reserve, purchase, given, cancel, deliver, message, open, createSanta, joinSanta, drawSanta and closeSanta. SQLite automatically migrates profiles, follows, updates and holds. List ownership and eligibility are checked inside transactions. No AWS setup is required locally. See [the cloud adapter notes](infra/CONNECTED.md#wondergift) for the separate Cognito and DynamoDB path.

Run `npm test --prefix backend` and `npm run test:local` (Chrome) for disposable social and gifting tests. Run `node scripts/profile-browser.mjs` to test main-account completion and a server restart using temporary SQLite storage. The room and call browser tests require an in-memory database. The local POST /local/test-storage check returns only a disposable-storage flag and runs before these tests launch Chrome.

Use `npm run test:wonder` with Chrome and LiveKit Server for the five-account call and second-login test. The script uses disposable local storage and synthetic camera and microphone tracks. Use `npm run lint` to check application, backend and test sources.

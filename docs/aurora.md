# Aurora Club in celebration rooms

Run `npm run celebrate` with LiveKit installed and open [FestiveVerse](http://127.0.0.1:5190/). Use the same server in two independent browser profiles. Normal development mode provides the floor and music without starting LiveKit.

1. Create a private celebration room. Choose **Enter Aurora Club** from the room, call or village menu.
2. The host can use **Invite Friends** inside Aurora. The existing celebration link also works. Link recipients must complete room admission. Direct recipients accept the room invitation. Neither path requires joining a second club.
3. Open **Shared playlist** and choose **Upload song**. Confirm your sharing rights. Each room holds ten songs across all members. MP3, WAV and audio MP4/M4A are supported where the browser can decode them. The existing limits are 32 MiB per file, four hours per song and 512 MiB per uploader. Members can remove their own uploads. The current host can remove any track.
4. The host starts playback and can delegate control to one DJ while retaining control. Each listener has their own mute and volume. Select **Join playback** if the browser blocks autoplay. Use WASD or the touch controls to move. Choose a dance, send an emote or minimize the controls to see more of the stage.
5. **Join video call** opens the same LiveKit conference as the celebration. Camera and microphone initially stay off. Enable them individually. Use Devices to change listening volume. Returning to the room keeps an active call. Leaving a call keeps your membership. After a refresh, choose **Return to** in the lobby and reenter Aurora.

## Access and persistence

The server derives a single Aurora ID from the immutable room code. This covers existing rooms without migration. The club has no independent join, invitation, membership or owner record. The first write creates playlist state with the room deadline. The parent room continues to use its existing 24-hour lifetime and membership rules.

The HTTP service checks the authenticated session and current parent membership. The live socket consumes a one-use ticket and rechecks the session and room before relaying messages. Uploads check membership and capacity in the same SQLite write transaction as the metadata and file insert. The dedicated clubFiles table holds audio bytes. Playback records contain track IDs, timestamps, position and revision. Signed download tickets expire after 30 seconds and require the same authenticated user and current membership. Expired playlist files are collected periodically.

Playback changes notify room sockets. Clients also reconcile with server time, recover after connectivity loss and load the current position on arrival. The server advances elapsed songs even if the original controller left. The host can replace or revoke a DJ assignment.

Leaving or removal invalidates floor and download access and triggers a LiveKit participant sweep. Previously downloaded bytes cannot be recalled. The local SFU tracks grants in process and cannot guarantee immediate rejection of replayed, unexpired grants across a service restart. See [video setup and limitations](video.md).

## Verification

Run `npm test --prefix backend` and `npm run build`. For an isolated two-account test, start `FV_DATABASE=:memory: npm run celebrate` and run `node scripts/aurora-browser.mjs` from another terminal. This uses Chrome generated media devices with real LiveKit transport. It checks admission, pre-admission denial, uploads, controls, sync, offline recovery, camera streams, refresh, mobile layout, concurrent capacity enforcement and removal. The browser script refuses a persistent database.

## Future integration

The local implementation uses SQLite and the existing Vite and LiveKit services. For SAM and DynamoDB Local, implement the authenticated room lookup and conditional playlist write in one transaction. Check live membership and deadline, playlist revision and capacity. Keep object bytes in private media storage behind an authorized delivery service. Add server-side decode and duration verification, malware scanning, durable LiveKit grant reconciliation and cross-instance WebSocket events. Current checks use browser metadata and server file signatures and size limits. Cross-network calling also needs reachable HTTPS, WSS and media transport. No cloud resources are provisioned.

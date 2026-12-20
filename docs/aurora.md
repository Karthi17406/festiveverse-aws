# Aurora Club in celebration rooms

Run `npm run celebrate` with LiveKit installed and open [FestiveVerse](http://127.0.0.1:5190/). Use the same server in two independent browser profiles. With LiveKit installed, `npm run dev` starts a separate local stack on port 5173. Everyone must use the same port.

1. Create a private celebration room. Choose **Enter Aurora Club** from the room, call or village menu.
2. The host can use **Invite Friends** inside Aurora. The existing celebration link also works. Link recipients must complete room admission. Direct recipients accept the room invitation. Neither path requires joining a second club.
3. Open **Shared playlist** and choose **Upload song**. Confirm your sharing rights. Each room holds ten songs across all members. MP3, WAV and audio MP4/M4A are supported where the browser can decode them. The existing limits are 32 MiB per file, four hours per song and 512 MiB per uploader. Members can remove their own uploads. The current host can remove any track.
4. The host starts playback and can delegate control to one DJ while retaining control. Each listener has their own mute and volume. Select **Join playback** if the browser blocks autoplay. Use WASD or the touch controls to move. Choose a dance, send an emote or minimize the controls to see more of the stage.
5. **Join video call** opens the same LiveKit conference as the celebration. Camera and microphone initially stay off. Enable them individually. Use Devices to change listening volume. Returning to the room keeps an active call. Leaving a call keeps your membership. After leaving a meeting or refreshing, use a valid invitation link or code to rejoin.

## Dance controls

- Use **Minimize call** for thumbnails or **Immersive view** to hide the call and DJ panel. **Restore call** and **Show DJ** work independently. Audio and video stay connected. A hidden panel does not mute you.
- Choose **Auto Dance** or select a style in **Dance Styles** to preview it on your avatar. The five starter tracks have known tempos. Other music uses 120 BPM. Without playback the server clock drives the loop. **Group Dance** opts into shared style changes. Selecting a new style while grouped changes it for everyone who opted in.
- For **Live Motion**, join the call, enable your camera and step back so both shoulders, elbows and legs are visible. The browser processes poses locally and shares rotations with the other dancers. **Dance Styles** also contains automatic fallback, a separate live-face opt-in and, during development, a skeleton overlay. **Stop** stops dance processing. Use the camera and microphone buttons separately to stop publishing media.
- Live faces use a cropped region from the existing camera track. The face option shares only crop bounds in addition to joint angles over the club socket. The original call still carries the ordinary camera view. Group photos require their own consent.

## Access and persistence

The server derives a single Aurora ID from the immutable room code. This covers existing rooms without migration. The club has no independent join, invitation, membership or owner record. The first write creates playlist state with the room deadline. The parent room continues to use its existing 24-hour lifetime and membership rules.

The HTTP service checks the authenticated session and current parent membership. The live socket consumes a one-use ticket and rechecks the session and room before relaying messages. Uploads check membership and capacity in the same SQLite write transaction as the metadata and file insert. The dedicated clubFiles table holds audio bytes. Playback records contain track IDs, timestamps, position and revision. Signed download tickets expire after 30 seconds and require the same authenticated user and current membership. Expired playlist files are collected periodically.

Playback changes notify room sockets. Clients also reconcile with server time, recover after connectivity loss and load the current position on arrival. The server advances elapsed songs even if the original controller left. The host can replace or revoke a DJ assignment.

Leaving or removal invalidates floor and download access and triggers a LiveKit participant sweep. Previously downloaded bytes cannot be recalled. The local SFU tracks grants in process and cannot guarantee immediate rejection of replayed, unexpired grants across a service restart. See [video setup and limitations](video.md).

## Verification

Run `npm test --prefix backend` and `npm run build`. Run `node --test scripts/rig.test.mjs` for the pose and choreography checks and `node scripts/celebrate.mjs --test-aurora` for the isolated two-account test. This uses Chrome generated media devices with real LiveKit transport. It checks admission, pre-admission denial, uploads, controls, sync, offline recovery, camera streams, refresh, mobile layout, concurrent capacity enforcement and removal. The browser script refuses a persistent database.

Run `npm run test:photos` for the meeting, dance and photo suite. To exercise real model inference with a local, consented full-body JPEG, use `node scripts/pose-check.mjs /path/to/sample.jpg` with port 5173 running, and `FV_POSE_SAMPLE=/path/to/sample.jpg npm run test:photos` to check joint delivery while immersive. Both checks expect clearly extended arms. The sample is supplied by the test operator and never committed. The integration test sends its generated camera stream to the second local browser through LiveKit. A static sample does not test real-time gesture accuracy.

For physical validation, join from two profiles. While in Live Motion turn your head, lift each arm, wave and bend one knee. Compare the second view with the first, repeat in Mini and Immersive, then turn off the camera and check fallback. Verify the camera light goes out on leave.

## Future integration

The local implementation uses SQLite and the existing Vite and LiveKit services. For SAM and DynamoDB Local, implement the authenticated room lookup and conditional playlist write in one transaction. Check live membership and deadline, playlist revision and capacity. Keep object bytes in private media storage behind an authorized delivery service. Add server-side decode and duration verification, malware scanning, durable LiveKit grant reconciliation and cross-instance WebSocket events. Current checks use browser metadata and server file signatures and size limits. Cross-network calling also needs reachable HTTPS, WSS and media transport. No cloud resources are provisioned.

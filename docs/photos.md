# Aurora Photo Booth and Memories

Start `npm run celebrate` and open [FestiveVerse](http://127.0.0.1:5190/). Join a celebration and enter Aurora Club. Choose the camera near the dance controls. The floor, music and any existing call stay mounted throughout the photo session.

## Take a photo

- **Instant Capture** photographs your dancing avatar and other active dancers who checked the instant-photo option. The option resets on floor disconnect. Instant photos use cartoon faces.
- **Group Photo** invites everyone on the floor. Any active member can start one. Accept with your avatar or decline. Move to the glowing ring yourself or choose **Line me up for this photo**. The arrangement applies only during the photo render. You keep your normal position and camera.
- The photographer can rotate, tilt, zoom, switch to wide angle or restore automatic framing. Choose 3, 5 or 10 seconds and press **Capture**. The server supplies a common deadline. A participant withdrawing during countdown cancels the shot.
- Review and retake, or choose a style, festive border, room name, date and caption. Original and edited PNGs remain separate. The camera requests 2560 × 1440 with a 1280 × 720 fallback. Group invitations expire after two minutes. Send a capture for review or save it within five minutes.
- **Memories** is available in the studio and celebration roster. Members can preview, download or request removal of published photos. The uploader and current host can delete a photo. Hosts see removal requests. A room holds up to 60 memories including drafts. Room expiry removes access and schedules media cleanup.

## Live faces and movement

Joining the booth never requests camera access. To use live features, first join the LiveKit room call, turn on your camera and keep the camera tiles visible. Frame yourself in the center and keep other people out of view. Live Face uses a circular center crop of the current call video attached to the avatar's head. It preserves the expression in the feed. No facial recognition is performed. Hidden or missing video prevents a requested live-face capture.

Each participant opts in per group photo. The photographer sees the authorized face in the viewfinder. Selecting **Send for approval** stores a private draft visible to the photographer and live-face participants. Each live-face participant reviews the result and approves sharing both versions before the gallery publishes it. Declining discards the draft. Downloads may remain on other devices even after deletion.

**Track my dance** is separate and optional. It runs [Google MediaPipe Pose Landmarker Lite](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) in the browser. The [version 1 model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) and WebAssembly runtime are served locally. Only nine joint angles are added to existing pose messages. The tracker drives the toy rig's arms, elbows, legs, knees and torso in the image plane. It falls back to existing dance animation without a usable pose. Tracking performance depends on device, visibility and lighting.

## Storage and deployment

Local photo sessions and short-lived capture permissions live in the application server process. The server checks the signed-in user, parent room, active socket, consent roster and capture deadline. Only an authorized room member can fetch bytes through the authenticated POST endpoint. The gallery stores metadata in SQLite. The private file adapter uses a database-specific directory under `~/.festiveverse/memories`. Tests use disposable directories. There are no public image routes.

For the future AWS implementation replace the file adapter with private S3 storage and move pending sessions, consent and approval transitions to shared conditional storage. Add server-side image decoding, re-encoding and content checks before public deployment. The local server validates PNG headers and size, and relies on the rendering client for image composition. It cannot prevent a modified client from uploading unrelated pixels or recording a call outside the booth. Private grants and downloads require the local server. No cloud resources are deployed.

## Tests

Run `npm test --prefix backend`, `npm run test:photos`, `npm run test:local` and `npm run build`. The photo suite requires Chrome and LiveKit on PATH. It uses generated camera and microphone feeds, an in-memory database and loopback ports 5290 and 7980–7982. The gallery restart test uses a separate temporary on-disk database.

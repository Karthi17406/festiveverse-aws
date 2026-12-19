# Private clubs

Run the local Vite server with the default backend. Sign in, continue to the celebration lobby and choose **My Clubs**. Use the same server for all members. The private database defaults to `~/.festiveverse/local.sqlite`. Its records and files persist across server restarts unless FV_DATABASE is set to :memory:. Back up that file securely. A static client build alone cannot serve clubs.

- **Members** includes invitation links, approvals and owner controls. Transfer ownership before leaving a club you created. Removing a member blocks rejoining through a link. Revocation stops future downloads. It cannot recall copies already downloaded.
- **Music** lets you upload music, explicitly share songs, request tracks and select a DJ. Only upload and share material you have rights to use. The library supports 10 songs per account, 100 shared tracks per club and a queue of 100. Browser codec support varies. If autoplay is blocked, use Join playback.
- **Floor** supports WASD or the touch arrows. Hold Shift to run. Drag to orbit and scroll to zoom. Use Capture to prepare a screenshot and Upload to publish it. Group dance can be stopped individually.
- **Wall** holds up to 100 memories. Files have a 32 MiB limit and each account has a 512 MiB total storage limit. A signed ticket expires after 30 seconds and requires a matching authenticated session and current access.
- **Chat** shows the latest 80 messages and events. **Style** changes shared settings. Each club and account has a 50-member or 50-club limit respectively.
- **Join call** uses the local WebRTC mesh. Use headphones and a secure browser context. In the call choose Invite to club to select or create a destination and send direct invitations. An invitation does not bypass approval or expiry.

## Verification

- `npm test --prefix backend` runs the backend tests.
- `FV_CLUB_TEST=1 npm run test:local` runs two isolated Chrome accounts with virtual camera and microphone devices, an in-memory database and the real local WebSocket and media endpoints.
- `npm run test:local` exercises the older multiplayer and gifting flows. `node scripts/check-camera.mjs` checks zoom behavior.

## Cloud work remaining

Clubs are disabled in AWS mode. Nothing in this feature provisions infrastructure. The local session, SQLite transactions, binary file route and in-process WebSocket groups need cloud adapters before enabling the UI in AWS mode.

1. Use verified Cognito subjects in the existing Lambda handler. Implement club and account membership indexes, invite lookup, playlist revisions and bounded chat and media collections in DynamoDB. Use conditional transactional writes for joins, quotas, removals and playback revisions.
2. Keep S3 objects private. Stage uploads, validate the decoded container and duration, scan files, enforce limits and publish metadata only after successful validation. The local validator checks signatures and sizes and uses client-supplied durations. It does not scan or transcode. Issue short-lived media access only after membership checks. If using CloudFront, keep an authenticated authorization layer to reject revoked access even before ticket expiry.
3. Map WebSocket connection IDs to verified memberships and invalidate them on logout, removal and deletion. Replace local polling and full-file downloads with revision notifications and authenticated range streaming for larger rooms. Provision an authorized TURN or SFU service and verify real calls across networks. The existing LiveKit celebration interface includes the invitation picker, but club calls use local mesh.
4. Repeat the browser suite with real cloud accounts and test recovery, concurrent edits, bandwidth and accessibility on physical devices before release.

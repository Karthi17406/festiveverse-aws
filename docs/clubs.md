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

## Social invitations

Open **My Clubs**, choose a club, then **Invite Friends**. The owner can start a party for 1, 2, 4 or 8 hours. Hosting status is hidden from nonmembers by default. The owner can show it to mutual followers and require join requests. Approve those requests under **Invitations**. The recipient still accepts before entering. Club members can send direct invitations when owner approval is disabled. With approval enabled, only the owner sends them. Celebration room hosts can invite directly to their existing temporary village room.

1. Sign in to separate accounts in two browser profiles using the same local server. Follow each other in WonderGift. The default invitation preference is mutual followers. Change it in **My Clubs → Invitation privacy** or WonderGift Notifications.
2. Choose **All friends** for the union of approved followers and following, or use one of the other filters. Search and select names or use **Select all**. In a call, **Invite to Party / Club** also provides a call participant filter. The picker only shows eligible accounts. Sending is limited to 500 recipients per minute per sender.
3. Choose permanent membership or temporary access and send. The recipient can accept or decline in the popup, My Clubs or Notifications. Dismissing a popup marks it read. Blocking stops direct invitations in both directions. A copied permanent club link remains subject to the existing link and approval rules. A party link opens an authorized invitation or discovery view and cannot grant membership on its own.
4. Verify that permanent membership survives sign-out. For temporary entry, try dancing, joining a call and playing Snowflake Sprint. End the party or revoke the guest from **Invitations** and verify the guest loses access. Temporary guests cannot read the Memory Wall, historical club chat or security settings.

Invitation records, preferences and invitation blocks use the existing local SQLite database. Recipient-specific WebSocket invalidations trigger authenticated inbox reads. Periodic refresh handles disconnects and expiry. Direct permanent invitations last up to seven days and are subject to the club's link restrictions. Temporary club grants end with the party. A celebration room uses its existing lifetime and five-person limit. The existing public cloud adapter does not implement these operations. Before enabling them in AWS mode, add Cognito-authorized Lambda handlers, DynamoDB recipient and room indexes with transactional grant checks, and authenticated API Gateway WebSocket delivery. Recheck expiry and membership when authorizing media and live connections.

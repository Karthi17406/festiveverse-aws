# FestiveVerse AWS readiness | 20 December 2026

**Public deployment is blocked.** This is a locally tested hosting candidate. No resources were created, IAM policies changed, subscriptions purchased, credits committed or deployments performed. No public URL or live AWS test users exist from this work.

## Read-only evidence

The configured AWS MCP proxy initialized, listed its tools and returned Sydney in its region list. The CLI under profile `festiveverse` confirmed the expected AccountFullAccessRole via STS. Free Tier returned `FREE`, `NOT_STARTED`, USD 100 remaining and zero Free Tier usage rows. Pricing and CloudTrail event lookup were readable. The usage result does not establish zero charges. Rerun `python3 scripts/aws-readiness.py` with that profile to check activation. It suppresses identifiers, tokens and resource names. A successful list call only establishes read access.

| Service | Read operation | Result on repeat check |
| --- | --- | --- |
| Cognito | ListUserPools | SubscriptionRequiredException |
| DynamoDB | ListTables | SubscriptionRequiredException |
| Lambda | ListFunctions | SubscriptionRequiredException |
| API Gateway REST and WebSocket | GetRestApis, GetApis | SubscriptionRequiredException |
| S3 | ListBuckets | NotSignedUp |
| Amplify | ListApps | UnauthorizedException with sign-up reminder |
| CloudFront, global endpoint | ListDistributions | OptInRequired |
| CloudWatch | DescribeAlarms | OptInRequired |
| CloudWatch Logs | DescribeLogGroups | SubscriptionRequiredException |
| EC2 and CloudFormation | DescribeRegions, ListStacks | OptInRequired |

Workload checks used ap-southeast-2. Cognito and DynamoDB also returned the subscription error in us-east-1, while Lambda there returned AccessDeniedException. The broad pattern, [account plan state](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/API_freetier_GetAccountPlanState.html) and Amplify's request to finish signup and verify payment details point to pending account activation. These responses cannot establish which verification step remains or whether any product is permanently excluded. Check the account email and console for verification requests. Follow [AWS activation guidance](https://repost.aws/knowledge-center/account-invalid-state) and contact account support if unresolved after 24 hours. Do not change plans, subscribe or broaden IAM to address these errors. Investigate any remaining permission denials independently after activation.

## Application and storage audit

The hosted build enables the full existing UI. The existing `aws` mode is a separate partial Lambda, DynamoDB, API Gateway and optional S3 implementation. Its browser feature gates exclude several social, music and media flows. Deploying it alongside a second room store would split participants and scores. The proposed single host serves both the static production build and the full API. Amplify Auth handles identity independently of Amplify Hosting. Local development remains available.

| Feature | Hosted data path | Lifetime |
| --- | --- | --- |
| Registration, verification, recovery and login | Amplify Auth to Cognito Lite. The Node API verifies [ID tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html) against the Sydney issuer, signing keys, audience, expiration, verified email and token purpose. | 15-minute ID tokens, 30-day refresh validity. A secure HttpOnly Strict cookie and per-tab authorization proof identify the server session. |
| Profiles, avatars, following and followers | SQLite accounts keyed by immutable Cognito subject, profiles, follows, connections, updates and search index | Persistent shared encrypted volume. The first registration form is temporary until verified. Interrupted signups use existing profile completion. |
| Private rooms, invitations, approval and membership | Room records and expiring invitations, social and party tables, server membership checks | Existing room lifetime including 24-hour celebration rooms. Expiration rules are preserved. |
| Multiplayer movement, chat and presence | Same-origin WebSocket with single-use ticket, membership and login checks | Socket and presence state expires. Motion interpolation and rendering stay in the browser. |
| Video, audio, live play notifications and spectators | Existing LiveKit grants and WebRTC, room events and spectator signaling | Live media, reactions, camera frames and pose tracking remain transient. No recording service. |
| Aurora Club, synchronized songs, uploaded media and photographs | Club, party and playback records, private clubFiles blobs, memories table and private files under /data | Membership-gated downloads. Retains existing consent, expiry, deletion and cleanup behavior. Active dance, playback and capture coordination can reset on restart. |
| WonderGift | Server-side wishlists, reservations, holds, exchange and delivery records | Transactional SQLite and existing privacy checks. |
| Village hunting and XP | Per-player progression and time-limited discoveries | Shared server records. Local effects and HUD state stay on device. |
| Stack Challenge, Arrow Challenge, Frost Racers, leaderboards, challenge sessions and Truth or Dare | Existing room activity, score, race and session handlers | Results follow existing room and player retention. No change to game rules. Controls, simulation, animation and prediction stay client-side. |

Direct browser storage in src is limited to fv-signin and fv-signout notifications and cleanup of the legacy festiveverse-local session key. Amplify manages its own persistent browser token cache. The access proof stays in memory. React and game stores hold forms, view state, selected devices, active calls, local previews, audio, 3D state and caches. Browser fixtures, intercepted APIs, fake media, test maps and disposable databases are for tests. Local development uses SQLite and local password recovery. Hosted mode disables the local password endpoints, test-storage endpoint and Vite middleware. The /local URL prefix stays for protocol compatibility. No development database, account hashes or media are copied to the release. Existing local accounts need new verified registrations. A historical data migration would require separate identity mapping and approval.

## Conditional resources and cost

Require verified Free Plan eligibility in this specific account before requesting creation. Stop if any prerequisite requires upgrading. The proposed resources are a Cognito Lite pool and public SRP client, one launch template, one t3.small Linux instance with Standard CPU credits, a security group, a single encrypted 20 GiB gp3 root disk and an automatically assigned public IPv4 address. Reuse a public subnet with internet gateway, VPC, key pair and an existing DNS name. No runtime IAM role, IAM keys, database service, NAT gateway, load balancer or paid monitoring is required. The server only needs public Cognito signing keys. Deployment permissions must be reviewed separately. Never attach the operator role to the host.

Sydney list rates from AWS Pricing GetProducts were USD 0.0264/hour for Linux shared t3.small and USD 0.096/GB-month for gp3. [Public IPv4](https://aws.amazon.com/vpc/pricing/) adds USD 0.005/hour. Check [EC2 Free Plan eligibility](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) for the chosen image and instance. Estimated gross base cost assuming the disk exists only for the indicated time and a 730-hour month follows.

| Time | Estimated USD before allowances |
| --- | ---: |
| 8 hours | 0.27 |
| 24 hours | 0.82 |
| 730 hours | 24.84 |

These are estimates, not limits. The retained disk alone is about USD 1.92 per month while stopped or after termination. Egress, Cognito usage beyond allowances, DNS, backups, taxes and extra services are excluded. One sustained 1 Mbps outbound stream transfers about 0.45 GB/hour per recipient. Multiply by streams and receivers for media fanout. Limit demo hours and participant count, monitor transfer, disk usage, CPU credits and remaining credits, and stop after the event with owner approval. Check for retained disks and pools separately. No automatic deletion or budget actions were set up.

## Deployment checklist

**Approval is required before provisioning, changing IAM or deploying.** The templates and the following steps are an unexecuted plan. The host template provisions a machine only. No user data script, credentials or automatic deployment are embedded.

1. Resolve account activation. Repeat the read checks. Confirm Free Plan eligibility for EC2, EBS, network, public address, Cognito Lite and CloudFormation in Sydney. Check Cognito email delivery limits, credits, image architecture, SSH key ownership, available instance quota, internet gateway, DNS control and the operator's fixed IPv4 /32. Confirm that default EBS encryption works without purchasing a key. Recheck actual prices before deciding.
2. Present a reviewed resource list, regional cost estimate and cleanup plan for approval. After approval only, use infra/cognito.yaml and infra/host.yaml in ap-southeast-2. Reuse compatible resources if available. The proposed deployment does not require infra/rooms.yaml. Keep the legacy stack separate. No permission grant is bundled.
3. Run npm ci on a trusted build machine using a recent Node 24 or later. For a local compilation check use `sh scripts/package-host.sh --check`. This produces .artifacts/fixture.tar.gz for game.invalid with deliberately unusable pool identifiers. Never deploy that archive. For a real release export FV_DOMAIN as the lowercase hostname without scheme, FV_POOL_ID and FV_CLIENT_ID as the public stack outputs, then run `sh scripts/package-host.sh`. It builds the hosted client and packages .artifacts/festiveverse.tar.gz. Only the production static assets, runtime source, locked package manifests, public identifiers and hosting files are included. Do not set secret VITE variables.
4. On the approved, patched Linux host, install Docker Engine and the Compose plugin. Review and pin validated container digests before public use. Restrict SSH to the operator and verify the SSH host key. Publish a DNS A record for the instance address. The address may change after stopping or replacing the instance. Update DNS before restarting public access. Allow inbound TCP 80 and 443 for Caddy and TCP 7881 and UDP 7882 for [LiveKit media](https://docs.livekit.io/transport/self-hosting/ports-firewall/). Keep 7880, 8080 and the proxy admin interface private. No TURN relay is included. Some corporate networks may block media.
5. Transfer the approved release over SSH to an operator-only directory. Create /var/lib/festiveverse with mode 0700 and owner 1000:1000 for the Node container on the encrypted volume. Unpack, then run `sh init.sh` once in the release directory. This creates private/api.env and private/livekit.yaml with matching random credentials. Preserve them securely across releases, outside dist and app. Avoid printing resolved Compose configuration. Run `docker compose config --quiet` followed by `docker compose up -d --build` only under deployment approval. Use a trusted operator for Docker access.
6. Check the internal HTTP health endpoint on 127.0.0.1 port 8080 for 204 and verify the public certificate, same-origin API and WebSockets. Use two real accounts on different networks to verify email delivery, sign-in, renewal past 15 minutes, logout, profile visibility, invitation approval, denial for a nonmember, movement, calls, media, XP, games, leaderboards, spectating and reconnect. Confirm recovery after a service restart and review transfer and storage use. The 16-person application limit is not a tested capacity guarantee on a small host.
7. Keep a consistent encrypted backup of the entire data directory before replacement, with the app stopped for a filesystem copy. Restore to the same /data path including hidden media directories. Do not put backups under dist. Confirm retention, backup destination and cost separately. This is a single point of failure with no automated backup, high availability or multi-instance synchronization. For rollback, preserve data and keys, use the previous compatible release and recheck health. Separately authorize any data restoration or deletion.

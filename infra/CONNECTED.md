# FestiveVerse connected development

## What runs locally

Use npm ci at the root and npm ci --prefix backend for Lambda. Start npm run dev -- --host 127.0.0.1. Empty VITE settings keep guest exploration available and disable account and room requests. Run the checks from the repository root in a separate terminal.

```sh
npm run build
npm test --prefix backend
node scripts/account-browser.mjs
node scripts/rooms-browser.mjs
node scripts/check-camera.mjs
npm test
node scripts/orbit-browser.mjs
cfn-lint -r ap-south-1 -t infra/cognito.yaml infra/rooms.yaml
sh scripts/package-rooms.sh
```

Chrome tests use Playwright-only account fixtures. The room test runs the actual room logic with in-memory persistence and intercepted browser transport in two separate browser contexts. These checks do not verify AWS services. Run the account test with empty room endpoints. The zip is built locally in .artifacts, outside the web build. No command here deploys anything.

## Data and trust boundaries

- The web client uses Amplify SRP and persistent browser sessions. API Gateway's REST Cognito authorizer verifies the ID token for the configured pool. Lambda checks the intended client, token type, email verification and expiry. No guest identity or client-supplied user ID grants room access.
- POST to the live stage root handles create, join, leave and ticket. A random 64-bit invitation is a reusable bearer invite for verified players. Send it privately. The link fragment pre-fills the join form. Invitations expire with the room after 24 hours. A localhost link only works where a local app is running.
- One DynamoDB table stores player name and outfit by Cognito sub, versioned room records, socket mappings and single-use 30-second tickets. Conditional writes protect the five-member limit. The first remaining member hosts after departure. Leaving removes membership. Disconnecting retains a seat for reconnect, with stale seats reclaimed after two minutes on the next join. Rejoin by code after reload. Profiles persist until explicitly deleted. Define account deletion and retention policy before public launch.
- Connect using the one-time ticket, never a JWT in the socket URL. Keep query strings out of logs. A hello binds the server-assigned connection. Ping every 15 seconds and consider presence stale after 45 seconds. A disconnected socket disappears from online presence. DynamoDB TTL is asynchronous, so reads also enforce expiry. New tickets require a valid session. Movement broadcasts check current room membership and connection, cap the standard client at 8 Hz and suppress unchanged poses except for periodic snapshots. Positions are client-reported. Before opening to untrusted traffic, add per-user abuse controls, authoritative movement checks, load tests, observability alarms and a cost budget. Stage throttles are shared and are not a spending cap.
- The runtime writes CloudWatch Lambda logs with seven-day retention. Keep API request/response body logging disabled. No Chime permissions, call endpoints or capture are enabled.

## AWS approval and setup

1. Have the account owner check Billing → Free Tier and AWS account settings for plan, service restrictions, quotas and available credits. No upgrade is required to run the local tests. The optional read action freetier:GetAccountPlanState in us-east-1 is independent of deployment. For the new AWS sign-up experience check https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html before considering Chime.
2. Obtain approval for each cloud change and any costs. Use an administrator-managed CloudFormation service role and a private existing Mumbai S3 artifact bucket. Prefer a reviewed change set. No developer access keys belong in the application. The action checklist below assumes an unencrypted-by-customer-key artifact using S3-managed encryption.
3. After approval, in Mumbai CloudFormation use cognito.yaml as festiveverse-auth. Copy PoolId and ClientId to .env.local as described in README.md. Restart Vite and complete real registration, verification, reset, sign-in and session checks with two email accounts in independent profiles before the rooms stack.
4. Once approved, upload .artifacts/rooms.zip to the existing bucket under festiveverse/rooms-<sha256>.zip. Use a new immutable key per build. Submit rooms.yaml as festiveverse-dev with parameters Bucket, Key, PoolId, ClientId and Origin (exact browser origin without trailing slash). Review the Lambda runtime role and CAPABILITY_IAM. Bump ReleaseV1 on changes to REST methods or CORS so API Gateway gets a new deployment. The table and user pool are retained on stack deletion and may keep incurring charges.
5. Set VITE_ROOM_API to RoomApi including its trailing slash and VITE_ROOM_SOCKET to RoomSocket. Restart Vite. Use separate signed-in profiles to create a room, copy an invitation, join, inspect the roster, enter the village, move both ways, interrupt connectivity, rejoin, leave and verify isolation from a third room. Repeat with expired and replayed tickets. Verify guest requests receive no access. Do not use live services without cost approval.
6. Chime is a separate decision. backend/media.mjs is an isolated SDK adapter excluded from the handler package entry points. Before enabling it, confirm account eligibility, meeting control and media regions, and price. Add authorized endpoints, conditional meeting persistence, attendee cleanup on leave/expiry, an incremented call generation per restart and client device controls. Return attendee credentials only to the matching authenticated member. Test two real cameras and microphones. No billable test was run.

## Deployment action checklist

These are requested IAM actions for the two templates and a CLI change-set workflow, including updates and rollback. They are a review baseline, not an effective-permissions test. Console helpers, organization controls, encryption keys and resource-provider versions may require additional permissions. Scope resources to ap-south-1, the account, these stacks and their generated resources wherever supported. Do not attach administrator access.

| Principal | Actions and scope |
| --- | --- |
| Developer or CI | cloudformation:CreateChangeSet, DescribeChangeSet, ExecuteChangeSet, DeleteChangeSet, DescribeStacks, DescribeStackEvents, ListStackResources on the two stacks and change sets. iam:PassRole only for the approved CloudFormation service role with iam:PassedToService = cloudformation.amazonaws.com. s3:PutObject only on the artifact prefix. Use inline template bodies. |
| CloudFormation service role trusted by cloudformation.amazonaws.com | s3:GetObject on the artifact prefix. iam:CreateRole, GetRole, DeleteRole, UpdateAssumeRolePolicy, TagRole, UntagRole, PutRolePolicy, GetRolePolicy, ListRolePolicies, DeleteRolePolicy, ListAttachedRolePolicies scoped to the generated festiveverse-dev-Runtime-* role. iam:PassRole only for that role to lambda.amazonaws.com. Administrator should restrict editable templates and enforce a runtime permission ceiling before delegating these powers. |
| Same service role, authentication | cognito-idp:CreateUserPool, DescribeUserPool, UpdateUserPool, DeleteUserPool, ListTagsForResource, TagResource, UntagResource, CreateUserPoolClient, DescribeUserPoolClient, UpdateUserPoolClient, DeleteUserPoolClient. Scope to the development pool after creation. |
| Same service role, compute | lambda:CreateFunction, GetFunction, GetFunctionConfiguration, UpdateFunctionCode, UpdateFunctionConfiguration, DeleteFunction, GetPolicy, AddPermission, RemovePermission, TagResource, UntagResource, ListTags for festiveverse-dev-rooms. |
| Same service role, storage | dynamodb:CreateTable, DescribeTable, UpdateTable, DeleteTable, DescribeTimeToLive, UpdateTimeToLive, ListTagsOfResource, TagResource, UntagResource on festiveverse-dev-Data-*. logs:CreateLogGroup, DescribeLogGroups, DeleteLogGroup, PutRetentionPolicy, DeleteRetentionPolicy, TagResource, UntagResource, ListTagsForResource on /aws/lambda/festiveverse-dev-rooms where supported. |
| Same service role, API resources | apigateway:GET, POST, PUT, PATCH, DELETE on the regional /restapis, /apis collections, their development API children and /tags/* as needed. Creation and list operations may require collection-level access. |
| Lambda runtime | Exactly the inline RoomRuntime policy in rooms.yaml. Only DynamoDB GetItem, PutItem, DeleteItem, log stream creation and log writes, and execute-api:ManageConnections for the generated WebSocket live stage. |
| Future media runtime only | chime:CreateMeeting, CreateAttendee, DeleteAttendee and DeleteMeeting for the prepared commands. No current grants. |

A separate administrator can execute reviewed stacks directly, leaving the developer's permissions unchanged. No IAM edits are needed for local work.

## WonderGift

The rooms Lambda also accepts authenticated `op: "wonder"` requests. It derives ownership from the verified Cognito subject. The same wishlist and exchange rules run locally with SQLite and in Lambda with the DynamoDB adapter. The adapter uses account keys for wishes, picks and messages, plus a separate room-scoped Santa record. Conditional transactional writes protect the owner list, giver history and applicable room and draw revisions. Room sockets receive an invalidation only. The next authenticated read applies visibility and returns the caller's assignment.

The optional `WonderBucket` parameter names an existing private S3 bucket. The deployment template grants the rooms Lambda read and write access to the `wonder/` prefix. Without it, small JPEG previews stay inline. The adapter rejects a single record over 395,000 serialized bytes. Configure retention and clean up unreferenced uploads before deployment. Never publish the bucket or include the full assignment record in a room response. The template creates no additional bucket. Review costs before deployment.

The local LiveKit service and SQLite social directory are independent of the AWS stack. Cloud accounts can follow room members from Friends’ Wishes. Use the existing app menu to reach exchanges without a call. Setting `VITE_MEDIA_PROVIDER=mesh` opts into the existing peer-to-peer room call on compatible networks. This path supplies no TURN relay. The five-user synthetic media test uses local LiveKit. It does not test a live Cognito, S3 or DynamoDB deployment.

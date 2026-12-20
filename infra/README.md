# Connect FestiveVerse to Cognito

No AWS credentials, API server, identity pool, hosted UI, domain or callback URL are needed by the game. Use a development pool first. Obtain approval before creating or changing resources. Choose one setup path.

## Existing pool or manual Console setup

1. Sign into AWS Console in the intended account and region. Open Amazon Cognito → User pools. Inspect existing pools for compatible email sign-in and standard attributes before creating anything. Avoid changing a shared production pool.
2. For a new pool choose **Create user pool**, **Single-page application (SPA)**, and name the application **festiveverse-browser**. Select email as the only sign-in identifier, enable self-registration, and require the standard attributes **email** and **name**. Leave return URL empty. Create the pool. Sign-in identifiers and required attributes are creation-time decisions.
3. In **Authentication → Sign-up**, check self-registration, automatic email verification and code delivery. In **Messaging → Message templates**, use a verification code instead of a link. Use Cognito email for low-volume development. Check delivery quotas before production.
4. In **Authentication → Sign-in**, use password sign-in with SRP, MFA off for this flow, and self-service recovery via verified email only. Set the password policy to at least 12 characters with uppercase, lowercase, numbers and symbols.
5. Under **Applications → App clients** select the SPA client. Confirm there is no client secret. If a secret exists, create a new public SPA client. Edit authentication flows to enable ALLOW_USER_SRP_AUTH and ALLOW_REFRESH_TOKEN_AUTH. Disable refresh token rotation for this flow. Enable token revocation and prevention of user existence errors. Set access and ID tokens to 15 minutes and refresh to 30 days. Save.
6. Under attribute permissions allow reading name, email and email_verified, and writing name and email. Save. Copy the user pool ID from pool overview and the client ID from the app client.

## CloudFormation alternative for a new pool

After approval, open CloudFormation → Create stack → With new resources → Choose an existing template → Upload a template file. Select infra/cognito.yaml, choose a unique stack name, review costs and region, then submit. Read PoolId and ClientId in Outputs. Stack deletion retains the user pool and its personal data. Delete retained resources separately only when authorized.

## Local setup and verification

Open .env.local in the project root (copy .env.example if missing). Set VITE_COGNITO_USER_POOL_ID to PoolId and VITE_COGNITO_CLIENT_ID to ClientId. Restart npm run dev. All VITE_ variables are browser-visible. Never add secrets. Amplify derives the region from the pool ID.

With no pool configured, Enter → Look around as guest opens solo exploration. Leave guest mode from the village menu. Guest mode creates no account or room membership.

After configuration, use two separate browser profiles with different email addresses. In each, click Enter, create a test account with a mailbox you control, verify the emailed code, sign in if prompted, rotate and choose a coat, continue and enter the village. Restart the browser and check automatic restoration. Use Menu → Celebration lobby → Sign out. Reload and verify that Enter requires login. Use Forgot password, enter the new code, and verify the previous password fails and the replacement succeeds. Check token refresh after 15 minutes.

Amplify persists credentials in browser storage accessible to page scripts. A future server-side Cognito adapter is required for HttpOnly cloud sessions. Use HTTPS in production and protect against XSS. Client-side guards control navigation only. Future room APIs must validate Cognito access token signatures, issuer, client ID, token use and expiry and authorize membership by sub. Never trust a display name for authorization.

With Vite running on 127.0.0.1:5173 and Chrome installed, run node scripts/account-browser.mjs, npm test, node scripts/check-camera.mjs and node scripts/orbit-browser.mjs. Browser tests use Playwright interception for account fixtures. They cannot certify AWS delivery or token behavior.

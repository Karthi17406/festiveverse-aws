# FestiveVerse session report

## Why users had to sign in again

The local adapter kept the only credential in sessionStorage. Closing the tab lost it, and the server imposed a 24-hour deadline. Amplify also used per-tab storage. The app waited for Enter before checking authentication and sent new members to the login form.

## What changed

The app starts behind a branded session check. A valid account goes to the saved outfit or required profile completion. Visitors keep the title and guest route. Registration signs in automatically where supported. Existing tab credentials require one new login.

The local server uses a 256-bit opaque HttpOnly, SameSite=Strict cookie. Production adds Secure and a __Host- prefix. SQLite stores digests. The default absolute lifetime is 30 days. Short-lived access credentials live in memory for up to 15 minutes and are bound to the cookie. The server checks expiry and the account revision, including after password reset. Renewal cannot extend the original deadline. See [configuration](../README.md#sessions).

Local requests require matching Origin and Host with the same scheme. JSON routes require POST with application/json. File routes also require POST and access credentials. Protected operations derive the user from the server session and check resource permissions. Socket access uses short-lived tickets and live session checks. Keep Vite on a trusted development host.

The app reads profile and outfit data during restoration. Social, WonderGift, club, invitation and preference views read existing account records when opened. The lobby lists active private room memberships and checks membership again on return. Joining a live call remains a user action. Room expiry and removal still apply.

Logout revokes the current session, expires the cookie and navigates to a fresh document to discard state. Other tabs receive a timestamp event and recheck the server. These events carry no credentials or account information. Failed logout shows a retry message. Clearing cookies, private browsing and disposable databases can end persistence early.

## Verification

- Backend suite passed 36 tests including simulated next-day renewal, the absolute deadline, password reset, authorization, gifts and social data.
- scripts/session-browser.mjs passed with a disposable Chrome profile, including full browser relaunch, tab reopening, reload without a password field appearing, CSRF rejection, access expiry, automatic renewal, revocation, cross-tab logout, account switching and private-room isolation.
- scripts/profile-browser.mjs passed existing-account completion, wishlist and server restart checks.
- Local and club browser suites passed guest restrictions, registration, rooms, avatar, gifts, rewards, chat, media, invitations, club membership and revocation checks.
- check.mjs and scripts/account-browser.mjs passed village, mobile and account smoke checks. The production build passed.

## Remaining integration

A physical computer reboot was not performed. Browser and server restarts were tested separately. Local accounts use test credentials and terminal recovery codes without email verification. No AWS resources were deployed. Live Cognito verification, delivery, renewal and sign-out require a configured pool. The optional adapter uses Amplify persistent browser storage, which page scripts can read. Cloud HttpOnly sessions require a server-side adapter. Cloud social, gifting, private-room discovery and club data need corresponding APIs and account mapping. A static bundle alone cannot provide these services.

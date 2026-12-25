# Optional gallery features

This fork adds English and French galleries, native file sharing on supporting browsers, and optional per-share discussions. The file picker offers copies through the same download policy as the gallery. It never submits the gallery URL to the native share sheet. Files above a combined 100 MiB use the existing download controls instead.

Build with Node 24. Use npm ci, npm run build, npm run lint and npm test from the workspace root. Set SOURCE_URL to the public source tree matching the deployed revision. The image workflow sets it at build time.

| Environment variable | Purpose |
| --- | --- |
| PREVIEW_ONLY=1 | Select previews for still images and playback for videos, even in archives. A GIF is sent as stored, with any comment or XMP text it embeds, when the share allows downloads. In an album archive it stays a still image. Immich can still serve an original video from playback while conversion is pending. |
| PRIVATE_LOGS=1 | Suppress application log details that may contain share keys. Protect reverse proxy logs separately. |
| PUBLIC_BASE_URL | HTTPS gallery origin, required with discussions |
| COMMUNITY_DB | SQLite filename in a writable persistent directory. Leave unset to disable discussions and statistics. |
| ADMIN_ORIGIN | Optional private HTTPS origin for moderation. Leave unset to disable the separate admin listener. |
| ADMIN_PORT | Internal port for that listener, default 3100 |

**Never expose the admin listener to untrusted clients.** It relies on an authenticating reverse proxy and network isolation. Checking the Host header alone does not authenticate a visitor. Limit requests at the proxy, especially the social routes that revalidate gallery membership against Immich. Use explicit trusted proxies, HTTPS and a restrictive referrer policy.

Each browser receives a random secure cookie. Its digest identifies an author. Clearing cookies loses author privileges and can circumvent a browser block. A nickname is optional and stored locally. Threads belong to a share and photo pair. A new share starts empty. Expiration preserves threads, and the moderator can mark a permanently deleted link for cleanup after 30 days. Restore it before that deadline to cancel. IP and user-agent event data expire after 30 days. Exclude these events from long-term backups.

Visits count completed gallery responses including refreshes. Browser counts are approximate. File counts include preparation for native sharing, even if the visitor later cancels. Range requests are excluded. Statistics do not establish delivery to another person.

# Comments and reactions

To enable discussions and statistics, add this line to the [quick start](README.md#run-the-gallery) `.env` and rerun step 3.

```dotenv
COMMUNITY_DB=/data/community.sqlite
```

Serve the whole hostname over HTTPS, including `/social/`. Rate-limit this route at your proxy. Every read and write checks access with Immich. Open the same photo through two different links and comment on one. The comment should appear only there.

## What gets stored

- A secure cookie identifies a browser for a year. Clearing it loses the ability to delete earlier comments and can bypass a block. Names are optional and unverified.
- The Docker volume `community` holds comments (120 characters), reactions, browser identifiers, blocks and counts. Removing the setting keeps the volume. Back it up before upgrades.
- Events record the request IP and browser information for 30 days. By default the IP may be your proxy's. [Configure trusted proxies](docs/config/ipp-options.md#trustproxy) only if you control the forwarding chain. Backups have their own retention.
- Refreshes count as visits. Preparing a file can count as a download even if the visitor cancels. Range requests are excluded.

## When a link stops working

Immich can give the same answer for an expired link and a deleted one. The proxy hides the share from the main dashboard when Immich explicitly rejects its key. A successful lookup or password prompt clears that status. Outages, empty albums and inactivity do not count as rejections.

**Automatic cleanup is off by default.** Set `UNAVAILABLE_DAYS=90` in `.env` for a 90-day grace period. A second explicit rejection at least 90 days after the first deletes that share's comments, reactions and statistics. The dashboard shows the earliest deletion date under **Show hidden shares**. Changing the setting applies to existing rejection dates. Set it to `0` to disable cleanup.

The database stores a SHA-256 digest of the random Immich key. It cannot poll the original link. A link must work through the proxy once to be recognized, and another request must arrive after the deadline to trigger deletion. Custom slugs do not trigger cleanup. If you reactivate a link, open it through the proxy to reset the timer.

**Archive** hides a conversation immediately and schedules deletion in 30 days even without another request. **Restore** cancels that manual schedule. Neither action changes Immich or deletes photos.

## Private moderation

The dashboard has **no built-in login**. Leave it off unless you can isolate it and authenticate every request. Anyone who reaches it with the expected hostname can read activity and moderate comments.

For a private, authenticated reverse proxy on the same host, add `ADMIN_ORIGIN: https://moderation.example.com` to the service's environment and `"127.0.0.1:3100:3100"` to its ports in Compose. Use your own HTTPS hostname. Preserve the Host header and forward only that private hostname to port 3100. Keep untrusted containers off the service network.

Before inviting visitors, verify that the public hostname returns 404 for `/data` and the private hostname denies signed-out requests. The internal admin port defaults to 3100 (`ADMIN_PORT`).

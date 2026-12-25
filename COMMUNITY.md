# Comments and reactions

To enable discussions and statistics, add this line to the [quick start](README.md#run-the-gallery) `.env` and rerun step 2.

```dotenv
COMMUNITY_DB=/data/community.sqlite
```

Serve the whole hostname over HTTPS, including `/social/`. Rate-limit this route at your proxy. Every read and write checks access with Immich. Open the same photo through two different links and comment on one. The comment should appear only there.

## What gets stored

- A secure cookie identifies a browser for a year. Clearing it loses the ability to delete earlier comments and can bypass a block. Names are optional and unverified.
- The Docker volume `community` holds comments (120 characters), reactions, browser identifiers, blocks and counts. Removing the setting keeps the volume. Back it up before upgrades.
- Events record the request IP and browser information for 30 days. By default the IP may be your proxy's. [Configure trusted proxies](docs/config/ipp-options.md#trustproxy) only if you control the forwarding chain. Backups have their own retention.
- Refreshes count as visits. Preparing a file can count as a download even if the visitor cancels. Range requests are excluded.

Expired links retain their conversations for reactivation. **Deleting a link in Immich does not erase its history here.** The stock install has no deletion feed. The dashboard can schedule a 30-day purge only for links an external job has marked missing. Never infer deletion from an expired link or an outage.

## Private moderation

The dashboard has **no built-in login**. Leave it off unless you can isolate it and authenticate every request. Anyone who reaches it with the expected hostname can read activity and moderate comments.

For a private, authenticated reverse proxy on the same host, add `ADMIN_ORIGIN: https://moderation.example.com` to the service's environment and `"127.0.0.1:3100:3100"` to its ports in Compose. Use your own HTTPS hostname. Preserve the Host header and forward only that private hostname to port 3100. Keep untrusted containers off the service network.

Before inviting visitors, verify that the public hostname returns 404 for `/data` and the private hostname denies signed-out requests. The internal admin port defaults to 3100 (`ADMIN_PORT`).

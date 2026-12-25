# Immich Public Proxy · community fork

Share an album with people who don't have an Immich account. Keep Immich private. This fork of [Alan Grainger's Immich Public Proxy](https://github.com/alangrainger/immich-public-proxy) adds English and French galleries, native file sharing and optional comments and reactions.

**One photo, two links, two conversations.** People on the family link can't read comments from the friends link. On supported phones the share button sends selected files without giving away the album link.

## Run the gallery

You'll need Immich 3 or later, Docker Compose and an HTTPS reverse proxy on the Docker host. No Immich API key is required.

1. Download `docker-compose.yml` from the [release assets](https://github.com/quentin-sommer/immich-public-proxy/releases) into an empty directory. The release file pins the image for that version. To test an unreleased revision, [build from source](CONTRIBUTING.md#build-the-gallery-locally).

2. Create a file named `.env` alongside it. Use an Immich address reachable **from the container** and a dedicated public HTTPS origin without a path or trailing slash.

   ```dotenv
   IMMICH_URL=http://immich.internal:2283
   PUBLIC_BASE_URL=https://photos.example.com
   ```

3. Start the gallery and check that it can reach Immich.

   ```sh
   docker compose up -d --wait
   curl -fsS http://127.0.0.1:3000/share/healthcheck
   ```

   Expect `ok`. Forward the entire public hostname to `127.0.0.1:3000`. Keep request paths out of logs, disable proxy caching and rate-limit requests. A share URL gives access to its contents.

4. Create a test link in Immich. Replace its origin with your gallery origin and open it in a private window. The bare homepage returns **404** by design. Once satisfied, set **Administration → Settings → Server → External domain** in Immich to your public origin to generate these URLs automatically.

## What visitors get

The [Compose example](docker-compose.yml) accepts random share links and follows Immich's download toggle for download and file-sharing buttons. Anyone who can view a file can save a copy. Native sharing accepts up to 100 MiB combined, subject to browser support.

Still photos use previews. **This does not guarantee metadata removal.** With downloads allowed, animated GIFs can include their original metadata. Immich can return an original video during conversion. Check sensitive files before sharing.

The proxy can remember share membership for 30 seconds. Revocation cannot recall files already received.

## Next steps

- [Enable comments, reactions and moderation](COMMUNITY.md). Off by default.
- [Configure the gallery](docs/config/ipp-options.md). The inline Compose settings replace the bundled config file.
- To update, back up the discussion volume, replace the release Compose file in the same directory and repeat step 3. Preserve any local edits, including private admin settings.
- [Contribute](CONTRIBUTING.md) · [Report a security issue](SECURITY.md) · [AGPL-3.0](LICENSE)

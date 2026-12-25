# Immich Public Proxy · community fork

Share an album with people who don't have an Immich account. Keep Immich private. This fork of [Alan Grainger's Immich Public Proxy](https://github.com/alangrainger/immich-public-proxy) adds English and French galleries, native file sharing and optional comments and reactions.

**One photo, two links, two conversations.** People on the family link can't read comments from the friends link. On supported phones the share button sends selected files without giving away the album link.

## Run the gallery

You'll need Immich 3 or later, Docker Compose and an HTTPS reverse proxy on the Docker host. No Immich API key is required.

1. Clone this fork and create a local configuration.

   ```sh
   git clone https://github.com/quentin-sommer/immich-public-proxy.git
   cd immich-public-proxy
   cat > .env <<EOF
   IMMICH_URL=http://immich.internal:2283
   PUBLIC_BASE_URL=https://photos.example.com
   EOF
   ```

2. Edit both URLs in `.env`. Use an Immich address reachable **from the container** and a dedicated public HTTPS origin without a path or trailing slash. Start the gallery.

   ```sh
   export REVISION=$(git rev-parse HEAD)
   docker compose up -d --build --wait
   curl -fsS http://127.0.0.1:3000/share/healthcheck
   ```

   In a new shell, run the export again before using Compose.

3. Expect `ok`. Forward the entire public hostname to `127.0.0.1:3000`. Keep request paths out of logs, disable proxy caching and rate-limit requests. A share URL gives access to its contents.

4. Create a test link in Immich. Replace its origin with your gallery origin and open it in a private window. The bare homepage returns **404** by design. Once satisfied, set **Administration → Settings → Server → External domain** in Immich to your public origin to generate these URLs automatically.

## What visitors get

The [Compose example](docker-compose.yml) accepts random share links and follows Immich's download toggle for download and file-sharing buttons. Anyone who can view a file can save a copy. Native sharing accepts up to 100 MiB combined, subject to browser support.

Still photos use previews. **This does not guarantee metadata removal.** With downloads allowed, animated GIFs can include their original metadata. Immich can return an original video during conversion. Check sensitive files before sharing.

The proxy can remember share membership for 30 seconds. Revocation cannot recall files already received.

## Next steps

- [Enable comments, reactions and moderation](COMMUNITY.md). Off by default.
- [Configure the gallery](docs/config/ipp-options.md). The inline Compose settings replace the bundled config file.
- To update a clean checkout, pull changes and rerun step 2, refreshing `REVISION`. This updates the gallery's source link. If you distribute changes, point `SOURCE_URL` at your corresponding public source.
- [Contribute](CONTRIBUTING.md) · [Report a security issue](SECURITY.md) · [AGPL-3.0](LICENSE)

# Contributing to the community fork

Keep the gallery read-only toward Immich. A shared link defines access. No Immich account, API key or database connection should be needed. Optional discussions live in a separate SQLite file.

## Run checks

From the repository root with Node 24 and npm, run

```sh
npm ci
npm run lint
npm run build
npm test
npm audit --workspace=app --omit=dev
```

## Build the gallery locally

Clone the fork, follow step 2 in the [quick start](README.md#run-the-gallery), and run these commands from the checkout.

```sh
export REVISION=$(git rev-parse HEAD)
docker compose up -d --build --wait
```

Refresh `REVISION` after changing commits or opening a new shell. If you distribute changes, set the Docker build argument `SOURCE_URL` to the corresponding public source.

## Find the code

- `shared/src` handles Immich requests, sessions and configuration.
- `app/src/index.ts` routes requests. `immich.ts` resolves shares, `gallery/` builds pages and `stream/` sends media.
- `app/src/client/` handles the browser. Keep English and French strings together in `app/src/shared/locale.ts`.
- `app/src/community.ts` owns discussion storage, access checks and the separate moderation listener.
- `upload-app/` is upstream's optional write service. This fork's Compose file and image workflow run only the gallery.

Test changes with synthetic data. Include a regression test for changed behavior and explain how to reproduce it. Keep real links, visitor records, configuration and logs out of patches.

The gallery workflow publishes commit-tagged images on main or manual dispatch. Attach the `docker-compose.yml` from the matching `gallery-compose` artifact to each release. Its image digest selects the same build on AMD64 and ARM64. For changes intended for upstream, follow [its contribution guide](https://github.com/alangrainger/immich-public-proxy/blob/main/CONTRIBUTING.md).

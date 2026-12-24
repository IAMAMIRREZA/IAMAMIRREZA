# Messenger

A self-hosted messaging application with a browser client, a Node.js server, a progressive web app, and Android client source. This repository contains the **14.1.1 source release** prepared for a fresh installation. It does not contain the previous installation's database, uploaded files, account-specific Cloudflare resource IDs, signing keys, or bundled Node.js executables.

> **Status:** This is a source release, not a security-audited production build. Evaluate the application and your deployment environment before exposing it to untrusted networks. Some mobile and alternative deployment paths require additional setup and testing. No signed Android APK is included.

## Features

The project includes private chats, groups and channels, attachments, replies, reactions, search, folders, scheduled messages, a web/PWA interface, and APIs for mobile clients. Availability and behavior can differ between the Node.js server and the optional Cloudflare Worker implementation.

## Requirements

- Node.js **18 or later** for the server. The main server uses Node.js built-in modules and has no npm runtime dependencies.
- A modern browser. Users on other devices need network access to the server.
- Optional: Docker with the Compose plugin; Java 17, Android SDK and Gradle for the native Android application; npm and platform SDKs for the Capacitor application.

## Quick start

```bash
git clone https://github.com/IAMAMIRREZA/IAMAMIRREZA.git
cd IAMAMIRREZA
npm start
```

Visit **http://localhost:3000** and create an account. For another device on the same network, use `http://<server-lan-ip>:3000`. The server listens on all interfaces by default. Stop it with Ctrl+C.

The first start creates a new local data store, a server secret, and an uploads directory. There are no preloaded user accounts or messages from the original installation. The application may create system data, including default stickers. The interface includes Persian and English support; not every historical document or interface string has been translated.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP listening port | `3000` |
| `MESSENGER_DATA_DIR` | Directory for application data, secret and uploads | Project directory |
| `MAX_UPLOAD_MB` | Maximum upload size in MiB | `512` |
| `HOST_LAN_IP` | Override the advertised LAN address when needed | Automatic detection |

For example, on Linux or macOS:

```bash
mkdir -p runtime
MESSENGER_DATA_DIR="$(pwd)/runtime" PORT=3000 npm start
```

The server exposes `GET /api/health` and `GET /api/config`. API routes also support the `/api/v1/` prefix. See `API.md` for the supplied API reference; it is a historical document and may not cover every feature in this version.

## Data and backups

Keep the complete runtime directory private. Back up `data.json`, `.secret`, `uploads/` and any other runtime files **together**, with the application stopped or using a consistent snapshot. Losing the secret or pairing it with a different data store may make existing data inaccessible. Do not commit runtime data or share backup files publicly. The included `.gitignore` excludes common runtime and credential files, but review your changes before every commit.

For a clean deployment use an empty data directory. This release does not migrate, overwrite or connect to the previous installation automatically.

## Docker

```bash
docker compose up -d --build
docker compose logs -f
# Stop without deleting data:
docker compose down
```

The Compose configuration stores persistent state in `./runtime` on the host and publishes port 3000. Back up that directory. Docker image builds require access to the Node base image. Container operation has not been tested as part of this release preparation.

## Project layout

| Path | Contents |
| --- | --- |
| `server.js`, `server-extras.js`, `media-crypt.js` | Node server and supporting modules |
| `public/` | Browser client, PWA assets, fonts, stickers and bundled third-party assets |
| `native/` | Native Android source and Gradle project |
| `mobile/` | Capacitor project and web asset copy script |
| `worker/` | Alternative Cloudflare Worker source and D1 schema |
| `tools/` | Development and regression scripts |
| `install/` | Supplied installers and platform helpers |

The existing repository-root `index.html` is separate from the application client at `public/index.html`.

## Android and mobile clients

The native project is under `native/`. Set up Java 17, Android SDK and the required build tools, then consult `native/README.md` and the Gradle configuration. The original signing key is not included; a fresh key cannot sign an in-place update to an application signed with a different key. The source includes an update endpoint, but this source release does not provide an APK at its referenced download path. Do not advertise the updater as functional until a matching signed APK and version metadata have been prepared and verified.

The optional Capacitor project is under `mobile/`; `npm install` there installs its dependencies, and `npm run sync:web` copies the web client. Android or iOS builds require their respective platform tooling. Mobile builds have not been verified for this release.

## Optional Cloudflare Worker

The Worker is a separate implementation; it does not use the local Node server's data store. Copy `worker/wrangler.toml.example` to `worker/wrangler.toml`, create your own D1 and media resources, replace every resource-ID placeholder, and follow `worker/README.md` after reviewing its commands. Never commit your account configuration or secrets. Worker functionality and deployment have not been verified for this release.

## Verification

```bash
npm run check
node tools/node-final-test.mjs
```

The first command checks JavaScript syntax. The second uses a temporary data store and tests selected Node-server workflows; it is not an exhaustive test suite or a security audit. Some other supplied tests have additional environment requirements.

## License and third-party notices

The supplied `package.json` declares the project license as MIT, but the source archive did not include a top-level project license file or copyright notice. Confirm the project owner's intended license before redistribution. Bundled assets and components may have their own terms; see the notices under `public/emoji-apple/`, `public/fonts/`, `public/vendor/mediapipe/`, and `native/`. Verify that you have redistribution rights for all bundled assets before publishing or reuse.

## Technology stack

- **JavaScript / Node.js**: server, API, web client and optional Cloudflare Worker.
- **Kotlin**: native Android application.
- **HTML and CSS**: browser interface and styles.# Messenger

A self-hosted messaging application with a browser client, a Node.js server, a progressive web app, and Android client source. This repository contains the **14.1.1 source release** prepared for a fresh installation. It does not contain the previous installation's database, uploaded files, account-specific Cloudflare resource IDs, signing keys, or bundled Node.js executables.

> **Status:** This is a source release, not a security-audited production build. Evaluate the application and your deployment environment before exposing it to untrusted networks. Some mobile and alternative deployment paths require additional setup and testing. No signed Android APK is included.

## Features

The project includes private chats, groups and channels, attachments, replies, reactions, search, folders, scheduled messages, a web/PWA interface, and APIs for mobile clients. Availability and behavior can differ between the Node.js server and the optional Cloudflare Worker implementation.

## Requirements

- Node.js **18 or later** for the server. The main server uses Node.js built-in modules and has no npm runtime dependencies.
- A modern browser. Users on other devices need network access to the server.
- Optional: Docker with the Compose plugin; Java 17, Android SDK and Gradle for the native Android application; npm and platform SDKs for the Capacitor application.

## Quick start

```bash
git clone https://github.com/IAMAMIRREZA/IAMAMIRREZA.git
cd IAMAMIRREZA
npm start
```

Visit **http://localhost:3000** and create an account. For another device on the same network, use `http://<server-lan-ip>:3000`. The server listens on all interfaces by default. Stop it with Ctrl+C.

The first start creates a new local data store, a server secret, and an uploads directory. There are no preloaded user accounts or messages from the original installation. The application may create system data, including default stickers. The interface includes Persian and English support; not every historical document or interface string has been translated.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP listening port | `3000` |
| `MESSENGER_DATA_DIR` | Directory for application data, secret and uploads | Project directory |
| `MAX_UPLOAD_MB` | Maximum upload size in MiB | `512` |
| `HOST_LAN_IP` | Override the advertised LAN address when needed | Automatic detection |

For example, on Linux or macOS:

```bash
mkdir -p runtime
MESSENGER_DATA_DIR="$(pwd)/runtime" PORT=3000 npm start
```

The server exposes `GET /api/health` and `GET /api/config`. API routes also support the `/api/v1/` prefix. See `API.md` for the supplied API reference; it is a historical document and may not cover every feature in this version.

## Data and backups

Keep the complete runtime directory private. Back up `data.json`, `.secret`, `uploads/` and any other runtime files **together**, with the application stopped or using a consistent snapshot. Losing the secret or pairing it with a different data store may make existing data inaccessible. Do not commit runtime data or share backup files publicly. The included `.gitignore` excludes common runtime and credential files, but review your changes before every commit.

For a clean deployment use an empty data directory. This release does not migrate, overwrite or connect to the previous installation automatically.

## Docker

```bash
docker compose up -d --build
docker compose logs -f
# Stop without deleting data:
docker compose down
```

The Compose configuration stores persistent state in `./runtime` on the host and publishes port 3000. Back up that directory. Docker image builds require access to the Node base image. Container operation has not been tested as part of this release preparation.

## Project layout

| Path | Contents |
| --- | --- |
| `server.js`, `server-extras.js`, `media-crypt.js` | Node server and supporting modules |
| `public/` | Browser client, PWA assets, fonts, stickers and bundled third-party assets |
| `native/` | Native Android source and Gradle project |
| `mobile/` | Capacitor project and web asset copy script |
| `worker/` | Alternative Cloudflare Worker source and D1 schema |
| `tools/` | Development and regression scripts |
| `install/` | Supplied installers and platform helpers |

The existing repository-root `index.html` is separate from the application client at `public/index.html`.

## Android and mobile clients

The native project is under `native/`. Set up Java 17, Android SDK and the required build tools, then consult `native/README.md` and the Gradle configuration. The original signing key is not included; a fresh key cannot sign an in-place update to an application signed with a different key. The source includes an update endpoint, but this source release does not provide an APK at its referenced download path. Do not advertise the updater as functional until a matching signed APK and version metadata have been prepared and verified.

The optional Capacitor project is under `mobile/`; `npm install` there installs its dependencies, and `npm run sync:web` copies the web client. Android or iOS builds require their respective platform tooling. Mobile builds have not been verified for this release.

## Optional Cloudflare Worker

The Worker is a separate implementation; it does not use the local Node server's data store. Copy `worker/wrangler.toml.example` to `worker/wrangler.toml`, create your own D1 and media resources, replace every resource-ID placeholder, and follow `worker/README.md` after reviewing its commands. Never commit your account configuration or secrets. Worker functionality and deployment have not been verified for this release.

## Verification

```bash
npm run check
node tools/node-final-test.mjs
```

The first command checks JavaScript syntax. The second uses a temporary data store and tests selected Node-server workflows; it is not an exhaustive test suite or a security audit. Some other supplied tests have additional environment requirements.

## License and third-party notices

The supplied `package.json` declares the project license as MIT, but the source archive did not include a top-level project license file or copyright notice. Confirm the project owner's intended license before redistribution. Bundled assets and components may have their own terms; see the notices under `public/emoji-apple/`, `public/fonts/`, `public/vendor/mediapipe/`, and `native/`. Verify that you have redistribution rights for all bundled assets before publishing or reuse.

# Messenger 14.1.1 — source release

This GitHub-oriented source package includes the Node.js server, web/PWA client, native Android project, Capacitor project, and optional Cloudflare Worker source.

## Fresh-install changes

- Excludes the prior installation's database, uploaded files, account configuration and bundled Node.js executables.
- Supplies a sanitized Cloudflare configuration template, runtime-data ignore rules, a persistent Docker volume and an English setup guide.
- Retains the existing repository-root `index.html`; the messaging client is under `public/`.
- Updates one older timed-media regression assertion to match the current hard-removal behavior also covered by the newer regression suite.

## Verification and limitations

- The server and browser JavaScript passed the included syntax check.
- A fresh Node.js runtime was started with an isolated temporary data directory; `/api/health` and the web entry point responded successfully.
- Selected Node server regression checks were run using synthetic data. See the repository README for commands and scope.
- Docker, Cloudflare deployment, Android and iOS builds were not validated. The archive does not contain a signed APK or the original signing key. The bundled updater references an APK which is not included.
- This release is not a security audit. Confirm licensing and rights to all bundled third-party assets before redistribution.

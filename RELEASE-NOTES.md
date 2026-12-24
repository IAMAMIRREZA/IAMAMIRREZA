# Messenger 14.1.2 — source release

This release contains the Node.js server, web/PWA client, and Android and Capacitor source projects. It builds on 14.1.1 with web interface and reliability improvements.

## What changed

- Improved profile transitions, dialog motion, profile layout, and the readability of the default chat background.
- Preserved the Liquid Glass folder selection indicator during list updates so it moves immediately when changing folders.
- Avoided saving or marking a message as edited when its text has not changed.
- Adjusted mobile chat layout to fit the visual viewport when the on-screen keyboard opens.
- Updated web build metadata to 14104 and application version metadata to 14.1.2.

## Android download: older version

`messenger-android-14.0.91-legacy.apk` is the pre-existing Android APK from the supplied source archive. Its package metadata identifies version 14.0.91 (version code 14091); it is **not** built from this 14.1.2 source and does not include the new web UI fixes. No 14.1.2 Android APK was built or tested for this release. Installing over another build depends on signing-key compatibility.

## Verification and limitations

- JavaScript syntax checks and selected browser tests ran against an isolated local data directory using synthetic accounts. Tests covered folder selection, unchanged and changed message edits, profile menu motion, and mobile viewport simulation. An actual iPhone keyboard was not tested.
- Android/iOS builds and Docker or Cloudflare deployment were not validated. The source archive excludes the previous installation's database, uploaded files, signing keys, and bundled Node.js executables.
- This is not a security audit. Confirm licensing and rights to bundled third-party assets before redistribution.

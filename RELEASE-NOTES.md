# Messenger 14.1.3 — web source release

## Changes

- Redesigned the web feature tour for desktop and mobile, with six bilingual slides, a responsive immersive stage, and a tour-only illustrated refraction effect.
- Added opening and closing animation for in-chat search and focus feedback for the main search. Reduced-motion and power-saving settings are respected.
- The Liquid Glass renderer and its underlying styles are unchanged. The refraction illustration is independent of that renderer.
- Includes the web fixes from 14.1.2. Web build: 14105.

## Android package

The attached `messenger-14.1.0-DEBUG-test-only.apk` is the user-provided **14.1.0 debug/test-only** build (version code 14100, debuggable enabled). It is older than the web source release and does not represent a newly built 14.1.3 APK. Its ZIP structure and manifest were checked, but installation and signing-key compatibility were not verified. Do not treat this APK as a production release.

SHA-256: `27bb1878c7c29e4f24996ebd112f225a992cd2ef540b01ef9b5ac6d33dae3949`

This is a source release, not a security-audited production build. Test and review before deployment.

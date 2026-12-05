# Bloom Design System V1 for Android

The Web repository's `src/theme/webUiMetrics.ts` defines the shared spacing, typography and UI geometry. Mirror its exact bytes to `src/theme/bloomUiTokens.ts` and update the SHA-256 pins in both Bloom UI Gates together when the design contract changes.

Use `WEB_SPACE`, `WEB_TYPE`, `WEB_LINE`, `WEB_WEIGHT` and `BLOOM_UI` in native styles. Respect the platform's text rendering through `BloomText` and `BloomScaledInput`. Keep the Web optical scale helper unused on Android. Use existing Android palette, motion, account appearance synchronization and safe-area APIs. Standard cards have clear corners. Use feature-owned status indicators where a status is present.

Native tap targets, text colour and motion use React Native APIs. Retain special layout required for the floating native tab gesture, the safe area of a bottom sheet, rich document formatting, media crops, math and graph geometry. Keep any new platform-specific geometry documented and centralized.

Run `node scripts/setup/check-bloom-ui.cjs` from a checkout with the baseline Git history. It checks the mirrored token checksum and compares native UI style declarations to commit `4beb5d9`. Runtime checks still cover theme mode, palette, font, scales 90–160%, system accessibility, small screens and reduced motion.

The Android offline Editor Bundle and sharing application must have provenance from a Web GitHub Actions artifact. Verify its exact SHA-256, byte count and bridge contracts before replacing the HTML.

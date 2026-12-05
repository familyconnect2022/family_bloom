# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.


# Family Bloom Android

Read `document/guides/BLOOM_DESIGN_SYSTEM.md` before making UI changes. Use the native Theme, safe areas and existing touch, feedback and navigation primitives. Run TypeScript, the Android Bloom UI Gate, the release source verifier and the existing CI jobs. Refresh the exact-byte source manifest whenever tracked source changes.

## Full Code

Push the Android component to `main` for owner testing. After each push, mirror the exact committed source and SHA into `familyconnect2022/family_bloom_fullcode` on `dev`, with its current CI evidence. Verify the source tree and manifest.

Promote only the exact version that passed CI and was accepted by the owner to Full Code `main`. When the owner requests a rollback, restore source from Full Code `main` in a new Android commit, run CI and resync `dev`. Preserve Git history. Exclude secrets, signing material, real environment files, user data and dependency/build caches. Source restoration must leave Firebase, Cloudinary and server data untouched.

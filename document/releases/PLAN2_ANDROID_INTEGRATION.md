# Plan 2-A candidate preparation

- Native baseline: ddde2007833e7ca42be280b0de52a1dd88b84a57 (R16R11R126; app version 1.3.82, versionCode 143092).
- Approved Web math parser source: b9c0ff136f29c9d2c1ed01fadae9233f1b4fc1c9; copied byte-for-byte to the existing native offline reader.
- Native rendering supports aligned/cases delimiters and an independent vector arrow rail. Text line metrics stay unchanged. No Firestore schema or permissions changes.
- The exact offline editor from successful Web Gate and handoff run 46630884565 has been integrated. SHA-256: d31510fb9b2aa76a0909d31be75b69a652e4423012756e3e187b758ea6ffb91b; bytes: 2440793; MathLive license included.
- Android candidate must pass all prior gates, the Plan 2 reader test, Metro export and APK build; physical device testing is still required. Main remains unchanged until verified.

- CI run 46636657276 passed editor contracts, reader, TypeScript, Metro and private rules; the pre-native structure gate rejected the license under assets/editor. Relocated the exact license bytes to document/licenses/MathLive_LICENSE.txt and updated the offline regression and source manifest without weakening any gate.

## Draft Manager 2.0 shared editor candidate (2026-12-03)

- Native baseline: 6b24bd7c7f3ad82d1ca7172b1cff6f1bd5554cbc. Web: 069c9f3c19ddc033eaf5e54aa2e88a0641f43e93 (19 commits newer than the previous editor origin).
- Exact Web Gate run 47010837912 artifact 15674392877; HTML SHA-256 4abcfd77901814fa4b1605525219f4200f4e6d75402daca409412cb44c03b871; 2447454 bytes. The MathLive license is unchanged.
- Native logout automatically attempts synchronization in verified scopes, prompting only on failure. No Firebase or Cloudinary migration or deletion is included.
- Candidate CI and physical two-device validation are required; native Garden UI parity remains subject to independent review.

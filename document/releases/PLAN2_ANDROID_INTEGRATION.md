# Plan 2-A candidate preparation

- Native baseline: ddde2007833e7ca42be280b0de52a1dd88b84a57 (R16R11R126; app version 1.3.82, versionCode 143092).
- Approved Web math parser source: b9c0ff136f29c9d2c1ed01fadae9233f1b4fc1c9; copied byte-for-byte to the existing native offline reader.
- Native rendering supports aligned/cases delimiters and an independent vector arrow rail. Text line metrics stay unchanged. No Firestore schema or permissions changes.
- The exact offline editor from successful Web Gate and handoff run 46630884565 has been integrated. SHA-256: d31510fb9b2aa76a0909d31be75b69a652e4423012756e3e187b758ea6ffb91b; bytes: 2440793; MathLive license included.
- Android candidate must pass all prior gates, the Plan 2 reader test, Metro export and APK build; physical device testing is still required. Main remains unchanged until verified.

- CI run 46636657276 passed editor contracts, reader, TypeScript, Metro and private rules; the pre-native structure gate rejected the license under assets/editor. Relocated the exact license bytes to document/licenses/MathLive_LICENSE.txt and updated the offline regression and source manifest without weakening any gate.

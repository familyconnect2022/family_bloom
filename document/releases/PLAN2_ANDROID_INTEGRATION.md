# Plan 2-A candidate preparation

- Native baseline: ddde2007833e7ca42be280b0de52a1dd88b84a57 (R16R11R126; app version 1.3.82, versionCode 143092).
- Approved Web math parser source: b9c0ff136f29c9d2c1ed01fadae9233f1b4fc1c9; copied byte-for-byte to the existing native offline reader.
- Native rendering supports aligned/cases delimiters and an independent vector arrow rail. Text line metrics stay unchanged. No Firestore schema or permissions changes.
- The actual editor asset is still the previous verified Plan 1 HTML until the new shared-host Web CI artifact is verified and transferred. Do not promote this preparation commit alone.
- Final Android candidate must pin exact Web source, artifact SHA-256 and bytes, include MathLive license, pass all previous source integrity and Android gates, and be tested on device.

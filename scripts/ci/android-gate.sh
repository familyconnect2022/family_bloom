#!/usr/bin/env bash
# Exact command blocks ported from f597b0231c8e1f1e20bc92640a9982d220ab8989. Each block runs in its own shell scope.
set -euo pipefail
export CI=true
export RUNNER_TEMP="${RUNNER_TEMP:-${TMPDIR:-/tmp}/bloom-ci}"
mkdir -p "$RUNNER_TEMP"
printf '\n%s\n' '[1/30] Verify exact source bytes before installing dependencies'
(
  set -euo pipefail

  node scripts/setup/verify-release-source.cjs
)
printf '\n%s\n' '[2/30] Plan 3 native garden scale and cache regression'
(
  set -euo pipefail
  export GARDEN_PERF_REPORT=garden-performance-metrics.jsonl
  node --test scripts/tests/performance/garden-performance.test.cjs
)
printf '\n%s\n' '[3/30] Verify editor, publish and media contracts'
(
  set -euo pipefail

  node --test scripts/tests/release/test-sharing-v2-native.cjs scripts/tests/release/test-family-document-foundation.cjs scripts/tests/release/test-family-editor-offline.cjs scripts/tests/release/test-r101-native-editor-transport.cjs scripts/tests/release/test-family-publish-manager.cjs scripts/tests/release/test-family-field-document.cjs scripts/tests/release/test-family-media-review.cjs scripts/tests/release/test-moment-form-draft-client.cjs scripts/tests/release/test-moment-draft-resume.cjs scripts/tests/release/test-moment-draft-images.cjs scripts/tests/release/test-moment-local-recovery.cjs scripts/tests/release/test-r43-native-publish-journal.cjs scripts/tests/release/test-r44-draft-catalogue.cjs
)
printf '\n%s\n' '[4/30] Bloom Web–Android parity gate'
(
  set -euo pipefail

  node --test scripts/tests/release/test-web-android-parity.cjs
)
printf '\n%s\n' '[5/30] Plan 2 native formula reader regression'
(
  set -euo pipefail

  node --test scripts/tests/release/test-plan2-native-formula-reader.cjs
)
printf '\n%s\n' '[6/30] Plan 1 crash diagnostics and formula safety'
(
  set -euo pipefail

  node --test scripts/tests/release/test-plan1-crash-diagnostics.cjs
)
printf '\n%s\n' '[7/30] Install dependencies in isolated CI checkout'
(
  set -euo pipefail

  npm ci --include=dev --no-audit --no-fund
)
printf '\n%s\n' '[8/30] node scripts/setup/check-package-lock.js'
(
  set -euo pipefail

  node scripts/setup/check-package-lock.js
)
printf '\n%s\n' '[9/30] Verify Android published image layout with a recycled event'
(
  set -euo pipefail

  node --test scripts/tests/release/test-published-image-layout.cjs
)
printf '\n%s\n' '[10/30] npm run route:check'
(
  set -euo pipefail

  npm run route:check
)
printf '\n%s\n' '[11/30] npm run source:imports-check'
(
  set -euo pipefail

  npm run source:imports-check
)
printf '\n%s\n' '[12/30] npm run source:syntax-check'
(
  set -euo pipefail

  npm run source:syntax-check
)
printf '\n%s\n' '[13/30] Verify idempotent Moment media retry'
(
  set -euo pipefail

  node --test scripts/tests/release/test-moment-adaptive-retry.cjs
)
printf '\n%s\n' '[14/30] Event transaction runtime regression'
(
  set -euo pipefail

  node --test scripts/tests/release/test-event-transaction-runtime.cjs
)
printf '\n%s\n' '[15/30] Family article publication contract'
(
  set -euo pipefail

  node --test scripts/tests/release/test-family-articles.cjs scripts/tests/release/test-r101-learning-parity.cjs
)
printf '\n%s\n' '[16/30] Bloom UI Gate and shared card regression'
(
  set -euo pipefail

  node scripts/setup/check-bloom-ui.cjs
  node scripts/tests/release/test-r10-home-event-card-typography.cjs
  node scripts/tests/release/test-m3r4-avatar-picker-and-progress.cjs
  node scripts/tests/release/test-m3r4r3-background-avatar-queue.cjs
)
printf '\n%s\n' '[17/30] TypeScript check'
(
  set -euo pipefail

  npm run typecheck
)
printf '\n%s\n' '[18/30] node scripts/tests/release/test-r16r11r15-local-preflight.cjs'
(
  set -euo pipefail

  node scripts/tests/release/test-r16r11r15-local-preflight.cjs
)
printf '\n%s\n' '[19/30] node scripts/tests/release/test-r33-lock-contract.cjs'
(
  set -euo pipefail

  node scripts/tests/release/test-r33-lock-contract.cjs
)
printf '\n%s\n' '[20/30] npm run build:entrypoints-check'
(
  set -euo pipefail

  npm run build:entrypoints-check
)
printf '\n%s\n' '[21/30] npm run phaseP2_37R2C:check'
(
  set -euo pipefail

  npm run phaseP2_37R2C:check
)
printf '\n%s\n' '[22/30] Android Metro production bundle (no deploy, no signing)'
(
  set -euo pipefail
  export EXPO_PUBLIC_SINGLE_SESSION_ENABLED='1'
  export EXPO_PUBLIC_SINGLE_SESSION_API_URL=https://session.example.invalid/api/session
  export EXPO_PUBLIC_MOMENT_MEDIA_API_URL=https://media.example.invalid
  npx expo export --platform android --output-dir dist-android-ci
)
printf '\n%s\n' '[23/30] Generate synthetic Firebase config for CI native build only'
(
  set -euo pipefail

  node scripts/setup/write-ci-google-services.cjs
)
printf '\n%s\n' '[24/30] Run pre-native Debug BAT and signed Release regression commands on CI'
(
  set -euo pipefail
  export EXPO_PUBLIC_SINGLE_SESSION_ENABLED='1'
  export EXPO_PUBLIC_SINGLE_SESSION_API_URL=https://session.example.invalid/api/session
  export EXPO_PUBLIC_MOMENT_MEDIA_API_URL=https://media.example.invalid
  failures=0
  # Reproduce a previously built Windows workspace without using user data.
  mkdir -p release
  test ! -e release/BUILD_RESULT.txt
  printf '%s\n' 'CI synthetic signed-build report' > release/BUILD_RESULT.txt
  trap 'rm -f release/BUILD_RESULT.txt' EXIT
  echo '>>> node scripts/setup/check-expo-dependencies.js'
  if ! node scripts/setup/check-expo-dependencies.js; then echo '::error::Failed: node scripts/setup/check-expo-dependencies.js'; failures=$((failures+1)); fi
  echo '>>> node scripts/setup/check-package-lock.js'
  if ! node scripts/setup/check-package-lock.js; then echo '::error::Failed: node scripts/setup/check-package-lock.js'; failures=$((failures+1)); fi
  echo '>>> node scripts/setup/check-effective-expo-config.js'
  if ! node scripts/setup/check-effective-expo-config.js; then echo '::error::Failed: node scripts/setup/check-effective-expo-config.js'; failures=$((failures+1)); fi
  echo '>>> node scripts/setup/check-board-audio-integrity.js'
  if ! node scripts/setup/check-board-audio-integrity.js; then echo '::error::Failed: node scripts/setup/check-board-audio-integrity.js'; failures=$((failures+1)); fi
  echo '>>> node scripts/setup/check-build-entrypoints.js'
  if ! node scripts/setup/check-build-entrypoints.js; then echo '::error::Failed: node scripts/setup/check-build-entrypoints.js'; failures=$((failures+1)); fi
  echo '>>> npm run phase15a4:check'
  if ! npm run phase15a4:check; then echo '::error::Failed: npm run phase15a4:check'; failures=$((failures+1)); fi
  echo '>>> node scripts/tests/release/test-a3-render-backend-urls.cjs'
  if ! node scripts/tests/release/test-a3-render-backend-urls.cjs; then echo '::error::Failed: node scripts/tests/release/test-a3-render-backend-urls.cjs'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_12_4:check'
  if ! npm run phaseP2_12_4:check; then echo '::error::Failed: npm run phaseP2_12_4:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_12_6:check'
  if ! npm run phaseP2_12_6:check; then echo '::error::Failed: npm run phaseP2_12_6:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_12_7:check'
  if ! npm run phaseP2_12_7:check; then echo '::error::Failed: npm run phaseP2_12_7:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_12_8:check'
  if ! npm run phaseP2_12_8:check; then echo '::error::Failed: npm run phaseP2_12_8:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_32:check'
  if ! npm run phaseP2_32:check; then echo '::error::Failed: npm run phaseP2_32:check'; failures=$((failures+1)); fi
  echo '>>> node scripts/tests/release/test-h25r2r2-release-preflight.cjs'
  if ! node scripts/tests/release/test-h25r2r2-release-preflight.cjs; then echo '::error::Failed: node scripts/tests/release/test-h25r2r2-release-preflight.cjs'; failures=$((failures+1)); fi
  echo '>>> node scripts/tests/release/test-h25r2r5-internet-connectivity.cjs --source-only'
  if ! node scripts/tests/release/test-h25r2r5-internet-connectivity.cjs --source-only; then echo '::error::Failed: node scripts/tests/release/test-h25r2r5-internet-connectivity.cjs --source-only'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_34:check'
  if ! npm run phaseP2_34:check; then echo '::error::Failed: npm run phaseP2_34:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_35:check'
  if ! npm run phaseP2_35:check; then echo '::error::Failed: npm run phaseP2_35:check'; failures=$((failures+1)); fi
  echo '>>> node scripts/setup/check-source-import-integrity.js'
  if ! node scripts/setup/check-source-import-integrity.js; then echo '::error::Failed: node scripts/setup/check-source-import-integrity.js'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_37R2C:check'
  if ! npm run phaseP2_37R2C:check; then echo '::error::Failed: npm run phaseP2_37R2C:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_37R2C_H6:check'
  if ! npm run phaseP2_37R2C_H6:check; then echo '::error::Failed: npm run phaseP2_37R2C_H6:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_37R2C_H7:check'
  if ! npm run phaseP2_37R2C_H7:check; then echo '::error::Failed: npm run phaseP2_37R2C_H7:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_37R2C_H8:check'
  if ! npm run phaseP2_37R2C_H8:check; then echo '::error::Failed: npm run phaseP2_37R2C_H8:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_37R2C_H9A:check'
  if ! npm run phaseP2_37R2C_H9A:check; then echo '::error::Failed: npm run phaseP2_37R2C_H9A:check'; failures=$((failures+1)); fi
  echo '>>> node scripts/setup/check-expo-route-uniqueness.cjs'
  if ! node scripts/setup/check-expo-route-uniqueness.cjs; then echo '::error::Failed: node scripts/setup/check-expo-route-uniqueness.cjs'; failures=$((failures+1)); fi
  echo '>>> npm run structure:check'
  if ! npm run structure:check; then echo '::error::Failed: npm run structure:check'; failures=$((failures+1)); fi
  echo '>>> npm run phaseP2_15_5_1:check'
  if ! npm run phaseP2_15_5_1:check; then echo '::error::Failed: npm run phaseP2_15_5_1:check'; failures=$((failures+1)); fi
  echo '>>> npm run doctor:native-check'
  if ! npm run doctor:native-check; then echo '::error::Failed: npm run doctor:native-check'; failures=$((failures+1)); fi
  echo '>>> npm run release:check'
  if ! npm run release:check; then echo '::error::Failed: npm run release:check'; failures=$((failures+1)); fi
  echo '>>> npm run typecheck'
  if ! npm run typecheck; then echo '::error::Failed: npm run typecheck'; failures=$((failures+1)); fi
  echo '>>> npm run login:pill-edges-check'
  if ! npm run login:pill-edges-check; then echo '::error::Failed: npm run login:pill-edges-check'; failures=$((failures+1)); fi
  echo '>>> npm run single-session:config-check'
  if ! npm run single-session:config-check; then echo '::error::Failed: npm run single-session:config-check'; failures=$((failures+1)); fi
  echo '>>> npm run single-session:check'
  if ! npm run single-session:check; then echo '::error::Failed: npm run single-session:check'; failures=$((failures+1)); fi
  echo '>>> npm run graph:web-parity:check'
  if ! npm run graph:web-parity:check; then echo '::error::Failed: npm run graph:web-parity:check'; failures=$((failures+1)); fi
  echo '>>> npm run graph:web-dashboard:check'
  if ! npm run graph:web-dashboard:check; then echo '::error::Failed: npm run graph:web-dashboard:check'; failures=$((failures+1)); fi
  echo '>>> npm run graph:relation-choice:check'
  if ! npm run graph:relation-choice:check; then echo '::error::Failed: npm run graph:relation-choice:check'; failures=$((failures+1)); fi
  echo '>>> npm run graph:postsave:check'
  if ! npm run graph:postsave:check; then echo '::error::Failed: npm run graph:postsave:check'; failures=$((failures+1)); fi
  echo '>>> npm run android:separation:check'
  if ! npm run android:separation:check; then echo '::error::Failed: npm run android:separation:check'; failures=$((failures+1)); fi
  echo "Pre-native Debug and signed Release failures: $failures"
  test "$failures" -eq 0
)
printf '\n%s\n' '[25/30] Generate Android project (synthetic Firebase, no production credentials)'
(
  set -euo pipefail
  export EXPO_PUBLIC_SINGLE_SESSION_ENABLED='1'
  export EXPO_PUBLIC_SINGLE_SESSION_API_URL=https://session.example.invalid/api/session
  export EXPO_PUBLIC_MOMENT_MEDIA_API_URL=https://media.example.invalid
  npx --no-install expo prebuild --platform android --clean --no-install
)
printf '\n%s\n' '[26/30] node scripts/setup/check-generated-android-package.js com.familybloom.android'
(
  set -euo pipefail

  node scripts/setup/check-generated-android-package.js com.familybloom.android
)
printf '\n%s\n' '[27/30] Verify generated native identity and actual Gradle module graph'
(
  set -euo pipefail
  export EXPO_PUBLIC_SINGLE_SESSION_ENABLED='1'
  export EXPO_PUBLIC_SINGLE_SESSION_API_URL=https://session.example.invalid/api/session
  export EXPO_PUBLIC_MOMENT_MEDIA_API_URL=https://media.example.invalid
  printf '\norg.gradle.jvmargs=-Xmx5g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8\norg.gradle.workers.max=2\n' >> android/gradle.properties
  set -o pipefail
  for attempt in 1 2 3; do
    export BLOOM_GRADLE_REFRESH=0
    if [ "$attempt" != 1 ]; then export BLOOM_GRADLE_REFRESH=1; fi
    log="$RUNNER_TEMP/bloom-native-graph-${attempt}.log"
    if node scripts/setup/check-p2_37r2c-native-package.js --require-node-module --require-resolve --require-effective-config --require-generated-project --require-gradle-project 2>&1 | tee "$log"; then
      exit 0
    fi
    if [ "$attempt" != 3 ] && grep -Fq 'Gradle projects command failed' "$log" && grep -Eiq "Plugin .* was not found in any of the following sources|Could not (GET|HEAD|resolve all (files|artifacts|dependencies))|Read timed out|Connection reset|UnknownHostException|HTTP (429|50[234])" "$log"; then
      echo 'Gradle repository resolution failed; retrying native graph with dependency refresh.'
      sleep 15
      continue
    fi
    exit 1
  done
)
printf '\n%s\n' '[28/30] Compile Debug APK and verify native DEX and audio (no device or distribution)'
(
  set -euo pipefail
  export EXPO_PUBLIC_SINGLE_SESSION_ENABLED='1'
  export EXPO_PUBLIC_SINGLE_SESSION_API_URL=https://session.example.invalid/api/session
  export EXPO_PUBLIC_MOMENT_MEDIA_API_URL=https://media.example.invalid
  (cd android && ./gradlew --no-daemon --stacktrace --console=plain --max-workers=2 :app:assembleDebug) 2>&1 | tee "$RUNNER_TEMP/bloom-debug-gradle.log"
  APK=$(find android/app/build/outputs/apk/debug -name '*.apk' -type f | head -n 1)
  test -n "$APK"
  node scripts/setup/check-p2_37r2c-apk-native-proof.js "$APK"
  node scripts/setup/check-board-audio-apk.js "$APK"
)
printf '\n%s\n' '[29/30] Compile unsigned Release APK, never publish or distribute'
(
  set -euo pipefail
  export EXPO_PUBLIC_SINGLE_SESSION_ENABLED='1'
  export EXPO_PUBLIC_SINGLE_SESSION_API_URL=https://session.example.invalid/api/session
  export EXPO_PUBLIC_MOMENT_MEDIA_API_URL=https://media.example.invalid
  set -o pipefail
  printf '\nandroid { buildTypes { release { signingConfig null } } }\n' >> android/app/build.gradle
  cd android
  df -h . "$HOME" || true
  free -h || true
  log="$RUNNER_TEMP/bloom-gradle.log"
  for attempt in 1 2 3; do
    refresh=()
    if [ "$attempt" != 1 ]; then refresh+=(--refresh-dependencies); fi
    if ./gradlew "${refresh[@]}" --no-daemon --stacktrace --console=plain --max-workers=2 :app:assembleRelease 2>&1 | tee "$log"; then
      exit 0
    fi
    df -h . "$HOME" || true
    free -h || true
    if [ "$attempt" != 3 ] && grep -Fq "Plugin [id: 'org.gradle.toolchains.foojay-resolver-convention', version: '1.0.0'] was not found" "$log"; then
      echo 'Gradle plugin resolution failed; retrying with dependency refresh.'
      sleep 15
      continue
    fi
    exit 1
  done
)
printf '\n%s\n' '[30/30] Inspect APK manifest, DEX and board audio (CI only)'
(
  set -euo pipefail

  APK=$(find android/app/build/outputs/apk/release -name '*.apk' -type f | head -n 1)
  test -n "$APK"
  node scripts/setup/check-p2_37r2c-apk-native-proof.js "$APK"
  node scripts/setup/check-board-audio-apk.js "$APK"
)

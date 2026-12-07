#!/usr/bin/env bash
# Exact command blocks ported from f597b0231c8e1f1e20bc92640a9982d220ab8989. Each block runs in its own shell scope.
set -euo pipefail
export CI=true
export RUNNER_TEMP="${RUNNER_TEMP:-${TMPDIR:-/tmp}/bloom-ci}"
mkdir -p "$RUNNER_TEMP"
printf '\n%s\n' '[1/2] Install isolated emulator test tools (no app dependency changes)'
(
  set -euo pipefail

  npm install --prefix "$RUNNER_TEMP/bloom-rules" --no-audit --no-fund firebase-tools@14 @firebase/rules-unit-testing@5 firebase@12
  npm list --prefix "$RUNNER_TEMP/bloom-rules" --depth=0
)
printf '\n%s\n' '[2/2] Test private paths with Firestore Emulator only'
(
  set -euo pipefail

  export BLOOM_RULES_TEST_DEPS="$RUNNER_TEMP/bloom-rules"
  "$BLOOM_RULES_TEST_DEPS/node_modules/.bin/firebase" emulators:exec --only firestore --project demo-family-bloom-r44 --config firebase.json "node scripts/tests/release/test-r44-private-rules-emulator.cjs"
)

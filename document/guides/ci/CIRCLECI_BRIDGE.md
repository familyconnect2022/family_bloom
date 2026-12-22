# Android CircleCI bridge trial — 2026-12-22

The owner has connected the CircleCI project and configured the repository secret `CIRCLECI_API_TOKEN`. Setup pipelines without workflows are expected. This file records the trial; the authoritative CI and release policy remains Full Code dev AGENTS.md until the owner accepts and the policy is reconciled.

- Test branch pushes (and the previously permitted dev/g1-auto-test-android branch) trigger the GitHub bridge, which requests CircleCI with `run_backup_ci=true`. CircleCI webhook-only pipelines remain disabled by default for this candidate.
- Required CircleCI jobs: bloom-android-source and bloom-android-private-rules. Preserve source integrity, Metro, existing preflight and Firestore rules. Routine CI does not compile, sign or upload APKs and does not run an Android device emulator. The legacy manually dispatched build workflow is not invoked.
- The bridge checks the exact candidate revision, CircleCI's loaded config source and both jobs, and lists required Android evidence. Only safe GET requests may be retried with limits; a failed/ambiguous POST is never repeated automatically. CI is not device acceptance.
- Never commit the CircleCI token or other credentials. GitHub receives the result, not the artifacts. No automatic promotion, deployment or Full Code snapshot. This fresh test candidate follows project setup after the earlier HTTP 403; verify actual API access and PASS before promoting.

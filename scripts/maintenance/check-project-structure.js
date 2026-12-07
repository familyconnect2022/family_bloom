const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
let pass = 0;
let fail = 0;
function check(label, ok, detail = '') {
  if (ok) {
    pass += 1;
    console.log(`PASS ${String(pass + fail).padStart(2, '0')} - ${label}`);
  } else {
    fail += 1;
    console.error(`FAIL ${String(pass + fail).padStart(2, '0')} - ${label}${detail ? ` :: ${detail}` : ''}`);
  }
}

const rootAgentFile = 'AGENTS.md';
const canonicalAgentGuide = 'document/guides/agents/AGENTS.md';
const rootEntries = fs.readdirSync(root, { withFileTypes: true });
const rootDocs = rootEntries
  .filter((entry) => entry.isFile() && entry.name !== rootAgentFile && /\.(md|txt)$/i.test(entry.name))
  .map((entry) => entry.name);
const rootCmd = rootEntries
  .filter((entry) => entry.isFile() && /\.cmd$/i.test(entry.name))
  .map((entry) => entry.name);
const rootBat = rootEntries
  .filter((entry) => entry.isFile() && /\.bat$/i.test(entry.name))
  .map((entry) => entry.name)
  .sort();
// Keep the structure gate synchronized with the canonical Windows entrypoint manifest.
// Adding a launcher must never cause a false FAIL after a successful FULL overlay.
const batManifest = JSON.parse(fs.readFileSync(path.join(root, 'scripts/setup/bat-entrypoints-manifest.json'), 'utf8'));
const allowedRootBat = batManifest.batFiles.filter((entry) => !entry.includes('/') && !entry.includes('\\')).sort();

check('Root has no Markdown/TXT documentation outside the AGENTS.md entry point', rootDocs.length === 0, rootDocs.join(', '));
const rootAgentPath = path.join(root, rootAgentFile);
check('Root AGENTS.md points to the canonical Android agent guide',
  fs.existsSync(rootAgentPath) &&
  fs.readFileSync(rootAgentPath, 'utf8').includes(canonicalAgentGuide) &&
  fs.existsSync(path.join(root, canonicalAgentGuide)));
const docsOutsideCanonical = [];
function scanDocumentation(current) {
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    // Patch backups are generated machine state, not live project documentation.
    if (['node_modules', '.git', '.expo', '.familybloom_backups', 'android', 'ios', 'dist'].includes(entry.name)) continue;
    const absolute = path.join(current, entry.name);
    const rel = path.relative(root, absolute).replace(/\\/g, '/');
    // Build-And-Sign.ps1 writes this exact local machine-generated report.
    // Preserve it and continue checking every other Markdown/TXT file in release/.
    if (entry.isFile() && rel === 'release/BUILD_RESULT.txt') continue;
    if (entry.isFile() && rel === rootAgentFile) continue;
    // Historical update payload is an inert package snapshot, not live project documentation.
    // Keep enforcing document/ for all live source and non-payload update files.
    if (/^updates\/[^/]+\/payload(?:\/|$)/.test(rel)) continue;
    if (entry.isDirectory()) {
      if (rel === 'document' || rel.startsWith('document/')) continue;
      scanDocumentation(absolute);
    } else if (entry.isFile() && /\.(md|txt)$/i.test(entry.name)) {
      docsOutsideCanonical.push(rel);
    }
  }
}
scanDocumentation(root);
check('All other Markdown/TXT documentation lives under document/', docsOutsideCanonical.length === 0, docsOutsideCanonical.join(', '));
check('Canonical document/ directory exists', fs.existsSync(path.join(root, 'document')));
check('Accidental plural documents/ directory is absent', !fs.existsSync(path.join(root, 'documents')));
check('Legacy top-level reports/ directory is absent', !fs.existsSync(path.join(root, 'reports')));
check(`Root has exactly ${allowedRootBat.length} declared BAT launchers and no CMD`,
  JSON.stringify(rootBat) === JSON.stringify(allowedRootBat) && rootCmd.length === 0,
  [...rootBat, ...rootCmd].join(', '));
check('Android BAT helpers are grouped by purpose under scripts/android', ['build','dev','install','eas','verify','maintenance'].every((group) => fs.existsSync(path.join(root, 'scripts/android', group))));
check('Retired companion Web source is absent from Android',
  ['src/web','public','vercel.json','src/app/_layout.web.tsx', 'src/app/+html.tsx', 'scripts/windows/web',
   'scripts/android/build/Family_Bloom_WEB_RUN_TEST.bat'].every(rel => !fs.existsSync(path.join(root, rel))));
check('Firebase deploy helpers have one canonical home under scripts/firebase',
  ['Indexes', 'Rules', 'Functions'].every((kind) => {
    const canonical = kind === 'Indexes'
      ? 'Family_Bloom_Deploy_Firestore_Indexes.bat'
      : kind === 'Rules'
        ? 'Family_Bloom_Deploy_Firestore_Rules.bat'
        : 'Family_Bloom_Deploy_Functions.bat';
    return fs.existsSync(path.join(root, 'scripts/firebase', canonical)) &&
      !fs.existsSync(path.join(root, 'scripts/maintenance', canonical));
  }));
check('Release reports are grouped under document/releases', fs.existsSync(path.join(root, 'document/releases/performance/p2/PHASE_P2_9_SOURCE_STRUCTURE_DOCUMENT_GOVERNANCE_BUILD_REPORT.md')));
check('Verification logs are grouped under document/verification', fs.existsSync(path.join(root, 'document/verification/A17_VERIFICATION_LOG.txt')));
check('Device and validation reports are grouped under document/reports',
  fs.existsSync(path.join(root, 'document/reports/device')) && fs.existsSync(path.join(root, 'document/reports/validation')));
check('Music machine state is outside document/',
  fs.existsSync(path.join(root, 'scripts/music/state/source-state.json')) &&
  fs.existsSync(path.join(root, 'scripts/music/reports/audius-audit-latest.json')) &&
  !fs.existsSync(path.join(root, 'document/music-catalog')));
check('iOS Firebase plist is retired from Android/Web source', !fs.existsSync(path.join(root, 'GoogleService-Info.plist')));

const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
check('app.json has no active iOS block', !app.expo?.ios);
check('package.json has no iOS run script', !pkg.scripts?.ios);
check('Android identity remains canonical', app.expo?.android?.package === 'com.familybloom.android');
check('Structure gate is registered', pkg.scripts?.['structure:check'] === 'node ./scripts/maintenance/check-project-structure.js');
check('P2.9 gate is registered', pkg.scripts?.['phaseP2_9:check'] === 'node ./scripts/maintenance/check-project-structure.js');

console.log(`\nFamily Bloom project structure gate: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);

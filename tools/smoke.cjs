// A full run in every mode, through tools/playtest.cjs, then tools/interrupt.cjs (pause, restart, quit,
// replay, photo, settings). Same needs: a dev server and a global Playwright.
// Args: [base url], default http://localhost:5198/
const { spawnSync } = require('child_process');
const base = process.argv[2] || 'http://localhost:5198/';
const champion = { 'ridgefall.champion': 'true', 'ridgefall.settings': '{"hard":true,"assist":true}' };
const MODES = [
  ['menu', ''],
  ['career', '?stage=1'],
  ['boss', '?stage=3'],
  ['daily', '?stage=daily'],
  ['weekly', '?stage=weekly'],
  ['free', '?free=4711.0.1200'],
  ['practice', '?stage=practice'],
  ['hard mode with landing help', '?stage=1', champion],
];
const failed = MODES.filter(([name, query, save = {}]) => {
  const run = spawnSync(process.execPath, [`${__dirname}/playtest.cjs`, base + query], {
    env: { ...process.env, K: '40', P: `smoke-${name.split(' ')[0]}-`, SAVE: JSON.stringify(save) },
    encoding: 'utf8', timeout: 9e5,
  });
  console.log(`${run.status === 0 ? 'ok  ' : 'FAIL'} ${name}`);
  if (run.status !== 0) console.log(run.stdout?.slice(-1500), run.stderr?.slice(-1500));
  return run.status !== 0;
});
console.log(failed.length ? `${failed.length} of ${MODES.length} modes failed` : `all ${MODES.length} modes finished a run`);
const broken = spawnSync(process.execPath, [`${__dirname}/interrupt.cjs`, base], { encoding: 'utf8', timeout: 6e5 });
console.log(`${broken.status === 0 ? 'ok  ' : 'FAIL'} interruptions`);
if (broken.status !== 0) console.log(broken.stdout?.slice(-1500), broken.stderr?.slice(-1500));
process.exitCode = failed.length || broken.status !== 0 ? 1 : 0;

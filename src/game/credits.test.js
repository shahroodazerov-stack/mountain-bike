import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('every CC BY asset in CREDITS.md is on the Credits screen', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const screens = read('./screens.js');
  const rows = [...read('../../public/assets/CREDITS.md').matchAll(/\["(.+?)" by (.+?)\]\(https:\/\/sketchfab\.com\/3d-models\/(\w+)\)/g)];
  assert.ok(rows.length > 0);
  for (const [, title, author, id] of rows) assert.ok(screens.includes(`model('${title}', '${author}', '${id}'`), `${title} by ${author} is missing`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeFor, verifyCode, windowAt, CODE_STEP_SECONDS } from '../src/lib/code.ts';

const now = 1_800_000_000;

test('code is six digits and stable inside a window', async () => {
  const a = await codeFor('s', 1, windowAt(now));
  assert.match(a, /^\d{6}$/);
  assert.equal(a, await codeFor('s', 1, windowAt(now)));
});

test('different events and secrets give different codes', async () => {
  const w = windowAt(now);
  assert.notEqual(await codeFor('s', 1, w), await codeFor('s', 2, w));
  assert.notEqual(await codeFor('s', 1, w), await codeFor('t', 1, w));
});

test('current and previous window verify; older and newer do not', async () => {
  const w = windowAt(now);
  assert.equal(await verifyCode('s', 1, await codeFor('s', 1, w), now), true);
  assert.equal(await verifyCode('s', 1, await codeFor('s', 1, w - 1), now), true);
  assert.equal(await verifyCode('s', 1, await codeFor('s', 1, w - 2), now + 0), false);
  assert.equal(await verifyCode('s', 1, await codeFor('s', 1, w + 1), now), false);
  assert.equal(await verifyCode('s', 1, await codeFor('s', 1, w), now + CODE_STEP_SECONDS * 2), false);
});

test('spaces are ignored; junk is rejected', async () => {
  const c = await codeFor('s', 1, windowAt(now));
  assert.equal(await verifyCode('s', 1, `${c.slice(0, 3)} ${c.slice(3)}`, now), true);
  assert.equal(await verifyCode('s', 1, '12345', now), false);
  assert.equal(await verifyCode('s', 1, 'abcdef', now), false);
});

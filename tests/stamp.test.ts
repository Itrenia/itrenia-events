import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stampAll } from '../scripts/stamp-assets.ts';

test('asset URLs carry current content hashes (run npm run stamp if this fails)', () => {
  assert.deepEqual(stampAll(false), []);
});

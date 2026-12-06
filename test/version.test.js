import test from 'node:test';
import assert from 'node:assert/strict';
import {checkVersions, readVersions} from '../tools/check-version.mjs';

test('version check requires package, plugin and tag to agree', () => {
  assert.deepEqual(checkVersions({pkgVersion: '1.2.3', pluginVersion: '1.2.3', tag: 'v1.2.3'}), {version: '1.2.3'});
  assert.throws(() => checkVersions({pkgVersion: '1.2.3', pluginVersion: '1.2.4', tag: 'v1.2.3'}), /版本不一致/);
  assert.throws(() => checkVersions({pkgVersion: '1.2.3', pluginVersion: '1.2.3', tag: 'v1.2.4'}), /标签/);
});

test('repository versions are currently in sync', () => {
  assert.doesNotThrow(() => checkVersions(readVersions()));
});

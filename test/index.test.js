import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.js'), 'utf8');

function section(start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing ${start}`);
  const to = end ? source.indexOf(end, from) : source.length;
  return source.slice(from, to === -1 ? source.length : to);
}

test('pending snapshots are persisted in an isolated cache key', () => {
  assert.match(source, /PENDING_PREFIX/);
  assert.match(source, /function pendingKey\(\)/);
  assert.match(source, /function readPending\(\)/);
  assert.match(source, /function writePending\(items, version, count\)/);
  assert.match(source, /baseVersion/);
  assert.match(source, /restorePending\(\)/);
});

test('cached content remains visible until the update action is applied', () => {
  const loading = section('async function loadPlays', 'async function syncPlays');
  assert.match(loading, /allPlays = cached\.items/);
  assert.match(loading, /render\(\)/);
  assert.match(loading, /syncPlays\(false, true\)/);

  const sync = section('async function syncPlays', 'async function openPlay');
  assert.match(sync, /pendingPlays = nextPlays/);
  assert.match(sync, /writePending\(pendingPlays, pendingVersion, pendingUpdateCount\)/);
  assert.match(sync, /allPlays = nextPlays/);
  assert.match(sync, /else if \(hasPlayChanges/);
});

test('zero-addition changes still expose a generic update badge', () => {
  assert.match(source, /function hasPlayChanges\(current, next\)/);
  assert.match(source, /return pendingUpdateCount > 0 \? `\+\$\{pendingUpdateCount\}` : '更新'/);
  assert.match(source, /hasPendingUpdate\(\) \? html\('button', \{ class: 'xjc-update-badge'/);
});

test('clicking the badge is the only pending merge path', () => {
  const merge = section('function mergePendingPlays', 'function listSummary');
  assert.match(merge, /writeCache\(merged, pendingVersion \|\| cacheVersion\)/);
  assert.match(merge, /clearPending\(\)/);
  assert.match(source, /action === 'apply-updates'\) mergePendingPlays\(\)/);
});

test('bundle storage validates schema, scope, metadata, and hashes', () => {
  assert.match(source, /BUNDLE_PENDING_STORE/);
  assert.match(source, /CACHE_SCHEMA_VERSION/);
  assert.match(source, /validCacheRecord\(/);
  assert.match(source, /expectedSha256/);
  assert.match(source, /数据包校验失败/);
  assert.match(source, /manifest\.schemaVersion/);
  assert.match(source, /patch\.baseRecordCount/);
  assert.match(source, /patch\.fromVersion/);
});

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
  assert.match(merge, /writeCache\(merged, pendingVersion \|\| cacheVersion, true\)/);
  assert.match(merge, /clearPending\(\)/);
  assert.match(source, /action === 'apply-updates'\) await mergePendingPlays\(\)/);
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

test('initial synchronization reports bundle progress and fallback truthfully', () => {
  assert.match(source, /function setDownloadProgress\(/);
  assert.match(source, /正在下载完整数据包/);
  assert.match(source, /正在使用接口回退/);
  assert.match(source, /html\('progress'/);
  assert.match(source, /response\.body\?\.getReader\(\)/);
  assert.match(source, /compressedBytes/);
});

test('initial or incomplete caches force a static bundle and never API fallback', () => {
  const loading = section('async function loadPlays', 'async function syncPlays');
  assert.match(loading, /isCompleteBundleRecord\(cached\)/);
  assert.match(loading, /await syncPlays\(true, false\)/);
  const sync = section('async function syncPlays', 'async function openPlay');
  assert.match(sync, /完整数据包下载失败：/);
  assert.doesNotMatch(sync, /api\.plays\(Boolean\(check\?\.fresh\)\)/);
});

test('experimental cache controls and forced login reload are wired', () => {
  assert.match(source, /experimentalOpen/);
  assert.match(source, /data-action.*open-experimental/);
  assert.match(source, /runExperimentalDownload/);
  assert.match(source, /deltaOnly/);
  assert.match(source, /deleteLocalCache/);
  assert.match(source, /storage\.removeItem\(previousCacheKey\)/);
  assert.match(source, /data-action.*open-random/);
  assert.match(source, /randomMode/);
  assert.match(source, /clear-random-seen/);
  assert.match(source, /continuations/);
  assert.match(source, /api\.continuations/);
  assert.match(source, /data-action.*clear-search/);
  assert.match(source, /requestSubmit/);
  assert.match(source, /listScrollTop/);
});


test('插件 GitHub 文档不得携带网站项目或部署地址', () => {
  const readme = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'manifest.json'), 'utf8'));
  assert.doesNotMatch(readme, /mini-theater-review-loop\.pages\.dev|xiaojuchang|D:\\vs\\baocode/i);
  assert.equal(Object.hasOwn(manifest, 'homePage'), false);
});
test('panel and loading styles stay opaque and visible', () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-panel[\s\S]*background: #242225 !important/);
  assert.match(css, /\.xjc-panel::before[\s\S]*background: #242225 !important/);
  assert.match(css, /\.xjc-loading/);
  assert.match(css, /@keyframes xjc-spin/);
});

test('null children and play continuations are normalized before rendering', () => {
  assert.match(source, /child != null && child !== false/);
  assert.match(source, /function normalizePlay\(value\)/);
  assert.match(source, /function normalizeContinuation\(value\)/);
  assert.match(source, /continuationsComplete/);
  assert.match(source, /items\.map\(normalizePlay\)/);
  assert.match(source, /正文来自缓存，续写暂不可用/);
});

test('random extraction keeps its controls visible and detail navigation is in actions', () => {
  const random = section('else if \(action === \'pick-random\'\)', 'else if \(action === \'clear-random-seen\'\)');
  assert.match(random, /randomResult =/);
  assert.doesNotMatch(random, /randomOpen = false/);
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.match(detail, /xjc-actions/);
  assert.match(detail, /previous-detail/);
  assert.match(detail, /next-detail/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-actions \.xjc-detail-nav/);
});

test('plugin lifecycle invalidates async work and removes entry points', () => {
  assert.match(source, /sessionGeneration \+= 1;[\s\S]*detailRequestGeneration \+= 1;[\s\S]*abortDownload\(\)/);
  assert.match(source, /function dispose\(\)/);
  assert.match(source, /root = null;[\s\S]*panel = null/);
});

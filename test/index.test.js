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
  assert.match(loading, /allPlays = normalizePlayList\(cached\.items\)/);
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
  assert.match(source, /function normalizePlay\(value, bundleContinuationsIncluded = false\)/);
  assert.match(source, /function normalizeContinuation\(value\)/);
  assert.match(source, /continuationsIncluded/);
  assert.match(source, /continuationsComplete/);
  assert.match(source, /items\.map\(\(item\) => normalizePlay\(item, bundleContinuationsIncluded\)\)/);
  assert.match(source, /正文来自缓存，续写暂不可用/);
  assert.match(source, /const detailMessages = \[\]/);
  assert.match(source, /panel\.append\(\.\.\.detailMessages\)/);
  assert.doesNotMatch(source, /detailError && content \?[\s\S]{0,160}: null,\s*html\('div', \{ class: 'xjc-message'/);
});

test('packaged continuations are complete even when the array is empty', () => {
  const normalize = section('function normalizePlay(', 'function categoryParts');
  assert.match(normalize, /hasContinuationField/);
  assert.match(normalize, /bundleContinuationsIncluded/);
  assert.match(normalize, /value\.continuationsIncluded === true/);
  assert.match(normalize, /continuationsIncluded,/);
  const open = section('async function openPlay', 'function isUsableChatElement');
  assert.match(open, /currentPlay\.continuationsIncluded === true/);
  assert.match(open, /if \(!continuationsIncluded\)/);
  assert.match(open, /api\.continuations/);
});

test('random mode buttons extract immediately and open details', () => {
  const pick = section('async function pickRandomAndOpen', 'function renderRandom');
  assert.match(pick, /randomOpen = false/);
  assert.match(pick, /await openPlay\(String\(picked\.id\)/);
  assert.match(pick, /parentView: 'random'/);
  const random = section('function renderRandom', 'function renderExperimental');
  assert.match(random, /random-mode-repeatable/);
  assert.match(random, /random-mode-unique/);
  assert.doesNotMatch(random, /pick-random/);
  assert.doesNotMatch(random, /抽取一篇/);
  assert.match(source, /randomMode = action\.endsWith\('unique'\) \? 'unique' : 'repeatable'[\s\S]*await pickRandomAndOpen\(randomMode\)/);
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.match(detail, /xjc-actions/);
  assert.match(detail, /previous-detail/);
  assert.match(detail, /next-detail/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-actions \.xjc-detail-nav/);
});

test('toolbar order and combined category/author filtering are wired', () => {
  const browser = section('function renderBrowser', 'function renderDetail');
  const order = [
    browser.indexOf("class: 'xjc-search-field'"),
    browser.indexOf('xjc-search-button'),
    browser.indexOf("name: 'category'"),
    browser.indexOf("name: 'author'"),
  ];
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  const visible = section('function visiblePlays', 'function categories');
  assert.match(visible, /if \(categoryFilter && !categories\.includes\(categoryFilter\)\) return false/);
  assert.match(visible, /if \(authorFilter && displayText\(play\.authorName\) !== authorFilter\) return false/);
  assert.match(visible, /preferenceView === 'bookmarks'/);
  assert.match(visible, /preferenceView === 'favorites'/);
  assert.match(visible, /preferenceView === 'played'/);
  assert.match(visible, /preferenceView === 'skipped'/);
  const change = section('function handlePanelChange', 'function renderSettings');
  assert.match(change, /data.get\('category'\)/);
  assert.match(change, /data.get\('author'\)/);
  assert.match(change, /render\(\)/);
});

test('local bookmarks favorites and play status persist and drive the header icons', () => {
  assert.match(source, /PREFERENCES_KEY = 'xjc-chajian\.play-preferences\.v1'/);
  assert.match(source, /function normalizePreferences/);
  assert.match(source, /function togglePreferenceMark/);
  assert.match(source, /function setPlayStatus/);
  assert.match(source, /bookmarks: normalizeIdList/);
  assert.match(source, /favorites: normalizeIdList/);
  assert.match(source, /playStatus/);
  assert.match(source, /data-action': 'preference-view'/);
  assert.match(source, /viewButton\('bookmarks'/);
  assert.match(source, /viewButton\('favorites'/);
  assert.match(source, /viewButton\('played'/);
  assert.match(source, /viewButton\('skipped'/);
  assert.match(source, /action === 'toggle-bookmark' \|\| action === 'toggle-favorite'/);
  assert.match(source, /action === 'mark-played' \|\| action === 'mark-skipped'/);
  assert.match(source, /clear-play-status/);
  assert.doesNotMatch(section('function render()', 'function renderLogin'), /html\('strong', \{ text: DISPLAY_NAME \}\)/);
});

test('complex pagination supports first last jump and page size controls', () => {
  const pager = section('function pagerNode', 'function renderList');
  assert.match(pager, /data-action': 'first-page'/);
  assert.match(pager, /data-action': 'previous-page'/);
  assert.match(pager, /data-action': 'next-page'/);
  assert.match(pager, /data-action': 'last-page'/);
  assert.match(pager, /data-action': 'jump-page'/);
  assert.match(pager, /data-page-input/);
  assert.match(pager, /data-page-size/);
  assert.match(source, /action === 'jump-page'/);
  assert.match(source, /data-page-size/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-pager-tools/);
  assert.match(css, /\.xjc-pager-pages/);
});

test('download completion becomes visible before persistence and progress phases are explicit', () => {
  const run = section('async function runExperimentalDownload', 'async function deleteLocalCache');
  const visible = run.indexOf("panel.dataset.loaded = '1'");
  const persist = run.indexOf('await writeCache(');
  assert.ok(visible >= 0 && persist > visible);
  assert.match(run, /loading = false;[\s\S]*await writeCache\(/);
  assert.match(run, /phase: 'saving'/);
  assert.match(run, /downloadStatus = 'complete'/);
  assert.match(source, /withTimeout\(writeBundleDb\(payload, scope\), 6000/);
  assert.match(source, /phase: 'decompressing'/);
  assert.match(source, /phase: 'parsing'/);
});

test('plugin lifecycle invalidates async work and removes entry points', () => {
  assert.match(source, /sessionGeneration \+= 1;[\s\S]*detailRequestGeneration \+= 1;[\s\S]*abortDownload\(\)/);
  assert.match(source, /function dispose\(\)/);
  assert.match(source, /root = null;[\s\S]*panel = null/);
});

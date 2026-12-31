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
  assert.match(css, /\.xjc-root, \.xjc-settings\s*\{[^}]*--xjc-panel:\s*#242225/);
  assert.match(css, /\.xjc-root\.xjc-theme-light\s*\{[^}]*--xjc-panel:\s*#faf9f7/);
  assert.match(css, /\.xjc-panel[\s\S]*background: var\(--xjc-panel\) !important/);
  assert.match(css, /\.xjc-panel::before[\s\S]*background: var\(--xjc-panel\) !important/);
  assert.match(css, /\.xjc-loading/);
  assert.match(css, /@keyframes xjc-spin/);
});

test('overlay is positioned inside a viewport-sized fixed root for native SillyTavern', () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  const rootRule = css.match(/\.xjc-root\s*\{[^}]*\}/)?.[0] || '';
  assert.match(rootRule, /position:\s*fixed/);
  assert.match(rootRule, /width:\s*100vw/);
  assert.match(rootRule, /height:\s*100vh/);
  assert.match(rootRule, /height:\s*100dvh/);
  assert.match(rootRule, /transform:\s*none !important/);
  assert.match(rootRule, /pointer-events:\s*none/);
  assert.match(css, /\.xjc-root > \.xjc-panel, \.xjc-root > \.xjc-floating-ball\s*\{[^}]*pointer-events:\s*auto/);
  const panelRule = css.match(/\.xjc-panel\s*\{[^}]*\}/)?.[0] || '';
  assert.match(panelRule, /position:\s*relative/);
  assert.match(panelRule, /transform:\s*none/);
  const ballRule = css.match(/^\.xjc-floating-ball\s*\{[^}]*\}/m)?.[0] || '';
  assert.match(ballRule, /position:\s*absolute/);
  assert.match(ballRule, /touch-action:\s*none/);
  const createBall = section('function createBall', 'function makeBallDraggable');
  assert.match(createBall, /if \(!root\?\.isConnected\) createPanel\(\)/);
  assert.match(createBall, /\(root\?\.isConnected \? root : document\.body\)\.append\(floatingBall\)/);
  assert.match(css, /\.xjc-list\s*\{[^}]*touch-action:\s*pan-y/);
  const contentRule = css.match(/\.xjc-content\s*\{[^}]*\}/)?.[0] || '';
  assert.match(contentRule, /touch-action:\s*pan-y/);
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
  const render = section('function render()', 'function renderLogin');
  assert.match(render, /'bookmarks', 'fa-bookmark', '书签'/);
  assert.match(render, /'favorites', 'fa-star', '收藏'/);
  assert.match(render, /'played', 'fa-circle-check', '已玩过'/);
  assert.match(render, /'skipped', 'fa-forward', '已跳过'/);
  assert.match(render, /toggle-preference-menu/);
  assert.match(render, /xjc-preference-menu-item/);
  assert.match(render, /html\('span', \{ text: label \}\)/);
  assert.match(render, /toggle-card-actions/);
  assert.match(render, /fa-eye/);
  assert.match(source, /action === 'toggle-bookmark' \|\| action === 'toggle-favorite'/);
  assert.match(source, /action === 'mark-played' \|\| action === 'mark-skipped'/);
  assert.match(source, /clear-play-status/);
  assert.doesNotMatch(render, /html\('strong', \{ text: DISPLAY_NAME \}\)/);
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

test('random detail header keeps both extraction buttons for continuous picks', () => {
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.match(detail, /detailParentView === 'random'/);
  assert.match(detail, /xjc-detail-random-modes/);
  assert.match(detail, /random-mode-repeatable/);
  assert.match(detail, /random-mode-unique/);
  const randomModesAt = detail.indexOf('xjc-detail-random-modes');
  const metaRowAt = detail.indexOf('xjc-detail-meta-row');
  assert.ok(randomModesAt >= 0 && metaRowAt > randomModesAt, 'random buttons should sit at the top of detail');
  const handler = section("else if (action === 'random-mode-repeatable'", "else if (action === 'clear-random-seen'");
  assert.match(handler, /await pickRandomAndOpen\(randomMode\)/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-random-modes\.xjc-detail-random-modes/);
});

test('word count is concise and shares the author/category row', () => {
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.doesNotMatch(detail, /字数：/);
  assert.match(detail, /xjc-detail-meta-row/);
  assert.match(detail, /\$\{content\.length\}字/);
  assert.match(detail, /xjc-detail-meta/);
  assert.match(detail, /xjc-word-count/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-detail-meta-row\s*\{[^}]*display:\s*flex/);
  assert.match(css, /\.xjc-detail-meta-row\s*\{[^}]*justify-content:\s*space-between/);
  assert.match(css, /\.xjc-word-count\s*\{[^}]*white-space:\s*nowrap/);
});

test('search field fits the placeholder and filter dropdowns share remaining width', () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-search-field\s*\{[^}]*flex:\s*0 0 auto[^}]*width:\s*calc\(10em \+ 22px\)/);
  const selectRule = css.match(/\.xjc-toolbar select\s*\{[^}]*flex:\s*1 1 0[^}]*\}/)?.[0] || '';
  assert.match(selectRule, /text-align:\s*center/);
  assert.match(selectRule, /text-align-last:\s*center/);
  assert.match(css, /\.xjc-toolbar select option\s*\{[^}]*text-align:\s*left/);
  assert.match(css, /\.xjc-search-field input:not\(:placeholder-shown\)/);
  const searchButtonRule = css.match(/\.xjc-toolbar \.xjc-search-button\s*\{[^}]*\}/)?.[0] || '';
  assert.match(searchButtonRule, /display:\s*flex/);
  assert.match(searchButtonRule, /align-items:\s*center/);
  assert.match(searchButtonRule, /justify-content:\s*center/);
  assert.match(searchButtonRule, /transform:\s*translateY\(-1px\)/);
});

test('pager page-size and page-jump controls are centered and aligned', () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  const controlsRule = css.match(/\.xjc-pager select, \.xjc-pager input\s*\{[^}]*\}/)?.[0] || '';
  assert.match(controlsRule, /height:\s*30px/);
  assert.match(controlsRule, /text-align:\s*center/);
  assert.match(controlsRule, /text-align-last:\s*center/);
  assert.match(css, /\.xjc-pager select option\s*\{[^}]*text-align:\s*center/);
  assert.match(css, /\.xjc-pager input\s*\{[^}]*text-align:\s*center/);
  assert.match(css, /\.xjc-pager-size, \.xjc-pager-jump\s*\{[^}]*align-items:\s*center[^}]*min-height:\s*30px/);
});

test('detail content and continuations split available space and rebalance when short', () => {
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.match(detail, /xjc-detail-body/);
  assert.match(detail, /xjc-detail-content-block/);
  assert.match(detail, /xjc-detail-continuation-block/);
  assert.match(detail, /scheduleDetailBalance\(\)/);
  const balance = section('function scheduleDetailBalance', 'function renderDetail');
  assert.match(balance, /block\.style\.flex = ''/);
  assert.match(balance, /blocks\.length < 2/);
  assert.ok(balance.indexOf("block.style.flex = ''") < balance.indexOf('blocks.length < 2'));
  assert.match(balance, /needsHalf/);
  assert.match(balance, /is-natural/);
  assert.match(balance, /style\.flex = '0 0 auto'/);
  assert.match(balance, /style\.flex = '1 1 0'/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-panel\.is-detail\s*\{[^}]*height:\s*min\(720px/);
  assert.match(css, /\.xjc-detail-body\s*\{[^}]*display:\s*flex[^}]*flex:\s*1 1 0[^}]*flex-direction:\s*column/);
  assert.match(css, /\.xjc-detail-block\s*\{[^}]*display:\s*flex[^}]*flex:\s*1 1 0[^}]*overflow:\s*hidden/);
  assert.match(css, /\.xjc-content-wrap\s*\{[^}]*position:\s*relative[^}]*flex:\s*1 1 auto/);
  assert.match(css, /\.xjc-detail-block \.xjc-content-wrap > \.xjc-content\s*\{[^}]*flex:\s*1 1 auto[^}]*overflow:\s*auto/);
  assert.match(css, /\.xjc-continuation-head\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(css, /\.xjc-continuation \.xjc-content-wrap\s*\{[^}]*flex:\s*1 1 auto/);
});

test('detail copy buttons are icon-only inside the content box top-right', () => {
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.doesNotMatch(detail, /xjc-content-head/);
  assert.match(detail, /class: 'xjc-content-wrap'[\s\S]*class: 'xjc-content'[\s\S]*class: 'xjc-icon-copy'[\s\S]*data-action': 'copy'[\s\S]*fa-copy/);
  assert.match(detail, /detailContinuations\.forEach\(\(continuation, index\)/);
  assert.match(detail, /copy-continuation/);
  assert.match(detail, /data-continuation-index/);
  assert.match(detail, /class: 'xjc-content-wrap'[\s\S]*class: 'xjc-content xjc-continuation-content'[\s\S]*class: 'xjc-icon-copy'[\s\S]*fa-copy/);
  assert.doesNotMatch(detail, /class: 'xjc-icon-copy'[\s\S]{0,800}text: '复制'/);
  assert.doesNotMatch(detail, /xjc-actions[\s\S]{0,200}data-action': 'copy'/);
  const handler = section("else if (action === 'copy-continuation'", "else if (action === 'copy-play'");
  assert.match(handler, /detailContinuations\[/);
  assert.match(handler, /navigator\.clipboard\.writeText\(text\)/);
  assert.match(handler, /已复制续写/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.doesNotMatch(css, /\.xjc-content-head/);
  assert.match(css, /\.xjc-icon-copy\s*\{[^}]*position:\s*absolute[^}]*top:\s*4px[^}]*right:\s*4px/);
  assert.match(css, /\.xjc-icon-copy\s*\{[^}]*width:\s*22px[^}]*height:\s*22px/);
  assert.doesNotMatch(css, /\.xjc-detail-block \.xjc-content-wrap > \.xjc-content::before/);
  const blockContentRule = css.match(/\.xjc-detail-block \.xjc-content-wrap > \.xjc-content\s*\{[^}]*\}/)?.[0] || '';
  assert.doesNotMatch(blockContentRule, /padding-right/);
});

test('list cards show the first content line and footer actions', () => {
  const firstLine = section('function firstContentLine', 'const CARD_ICONS');
  assert.match(firstLine, /split\(\/\\r\?\\n\//);
  assert.match(firstLine, /listSummary\(play\)/);
  const list = section('function renderList', 'function clearSession');
  assert.match(list, /firstContentLine\(play\)/);
  assert.match(list, /metaRowChildren\(play\)/);
  assert.match(list, /xjc-card-author-row/);
  assert.match(list, /xjc-card-summary-row/);
  assert.match(list, /xjc-card-content-row/);
  assert.match(list, /cardIcon\('summary'\)/);
  assert.doesNotMatch(list, /cardIcon\('content'\)/);
  assert.match(list, /xjc-card-footer/);
  assert.match(list, /copy-play/);
  assert.match(list, /fill-play/);
  assert.match(list, /send-play/);
  const actions = section("else if (action === 'copy-play'", "else if (button.dataset.playId)");
  assert.match(actions, /allPlays\.find/);
  assert.match(actions, /navigator\.clipboard\.writeText/);
  assert.match(actions, /fill\(text\)/);
  assert.match(actions, /await send\(text\)/);
  const icons = section('const CARD_ICONS', 'function cardIcon');
  assert.match(icons, /author:/);
  assert.match(icons, /category:/);
  assert.match(icons, /summary:/);
  assert.doesNotMatch(icons, /content:/);
  assert.match(icons, /<svg viewBox="0 0 24 24"/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-card-footer\s*\{[^}]*justify-content:\s*space-between/);
  assert.match(css, /\.xjc-row-icon svg/);
  assert.match(css, /\.xjc-card \.xjc-card-content-row \.xjc-card-row-text\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.xjc-card \.xjc-card-summary-row\s*\{[^}]*color:\s*var\(--xjc-muted\)/);
  assert.match(css, /\.xjc-card \.xjc-card-summary-row \.xjc-card-row-text\s*\{[^}]*display:\s*block[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);
});

test('author and category are separated by a divider in list and detail', () => {
  const metaHelper = section('function metaRowChildren', 'function iconButton');
  assert.match(metaHelper, /cardIcon\('author'\)/);
  assert.match(metaHelper, /xjc-meta-divider/);
  assert.match(metaHelper, /cardIcon\('category'\)/);
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.match(detail, /metaRowChildren\(play, 'xjc-detail-meta-text'\)/);
  assert.match(detail, /cardIcon\('summary'\)/);
  assert.match(detail, /xjc-detail-summary/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-meta-divider\s*\{[^}]*width:\s*1px/);
  assert.match(css, /\.xjc-detail-summary\s*\{[^}]*display:\s*flex/);
});

test('random reset button has visible styling and comfortable height', () => {
  const random = section('function renderRandom', 'function renderExperimental');
  assert.match(random, /class: 'xjc-random-reset'/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  const rule = css.match(/\.xjc-random-reset\s*\{[^}]*\}/)?.[0] || '';
  assert.match(rule, /width:\s*100%/);
  assert.match(rule, /min-height:\s*40px/);
  assert.match(rule, /background:\s*var\(--xjc-control-bg\) !important/);
  assert.match(rule, /color:\s*var\(--xjc-control-text\) !important/);
});

test('detail meta spacing stays compact', () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-detail-meta-row\s*\{[^}]*margin:\s*2px 0/);
  assert.match(css, /\.xjc-summary\s*\{[^}]*margin:\s*2px 0 4px/);
  assert.match(css, /\.xjc-detail-body\s*\{[^}]*margin:\s*2px 0 4px/);
});

test('preference and play status actions preserve list scroll position', () => {
  const helper = section('function rerenderKeepingListScroll', 'function cardIcon');
  assert.match(helper, /list\.scrollTop/);
  assert.match(helper, /render\(\)/);
  assert.match(helper, /nextList\.scrollTop = listScrollTop/);
  const actions = section("else if (action === 'toggle-bookmark'", "else if (action === 'open-experimental'");
  assert.match(actions, /togglePreferenceMark\(listName, id\)[\s\S]*rerenderKeepingListScroll\(\)/);
  assert.match(actions, /setPlayStatus\(id, nextStatus\)[\s\S]*rerenderKeepingListScroll\(\)/);
  assert.match(actions, /setPlayStatus\(id, ''\)[\s\S]*rerenderKeepingListScroll\(\)/);
  assert.doesNotMatch(actions, /render\(\)/);
});

test('detail fill and send are icon-only in the clear-status row', () => {
  const detail = section('function renderDetail', 'async function loadPlays');
  assert.match(detail, /class: 'xjc-detail-preferences'[\s\S]*clear-play-status[\s\S]*iconButton\('fill'[\s\S]*iconButton\('send'/);
  assert.doesNotMatch(detail, /text: '填入'/);
  assert.doesNotMatch(detail, /text: '发送'/);
  assert.doesNotMatch(detail, /xjc-send-button/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-detail-preferences\s*\{[^}]*flex-wrap:\s*nowrap/);
});

test('preference summary menu switches between four mark views', () => {
  const render = section('function render()', 'function renderLogin');
  assert.match(render, /preferenceMenuOpen/);
  assert.match(render, /role: 'menu'/);
  assert.match(render, /role: 'menuitem'/);
  assert.match(render, /fa-tags/);
  const handler = section("else if (action === 'toggle-preference-menu'", "else if (action === 'preference-view'");
  assert.match(handler, /preferenceMenuOpen = !preferenceMenuOpen/);
  const view = section("else if (action === 'preference-view'", "else if (action === 'toggle-bookmark'");
  assert.match(view, /preferenceMenuOpen = false/);
  assert.match(view, /listScrollTop = 0/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-preference-menu\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.xjc-preference-menu-item, \.xjc-theme-menu-item\s*\{[^}]*display:\s*flex/);
});

test('eye button hides list mark actions and floats utilities onto content row', () => {
  assert.match(source, /cardActionsVisible: value\?\.cardActionsVisible === true/);
  assert.match(source, /function cardActionsHidden\(\) \{\s*return preferences\(\)\.cardActionsVisible !== true;/);
  assert.match(source, /function setCardActionsHidden/);
  assert.match(source, /cardActionsVisible: !hidden/);
  const render = section('function render()', 'function renderLogin');
  assert.match(render, /const actionsHidden = cardActionsHidden\(\)/);
  assert.match(render, /xjc-icon-button xjc-visibility-button\$\{!actionsHidden \? ' is-active' : ''\}/);
  assert.match(render, /'aria-pressed': String\(!actionsHidden\)/);
  const handler = section("else if (action === 'toggle-card-actions'", "else if (action === 'preference-view'");
  assert.match(handler, /setCardActionsHidden\(!cardActionsHidden\(\)\)/);
  assert.match(handler, /rerenderKeepingListScroll\(\)/);
  const list = section('function renderList', 'function clearSession');
  assert.match(list, /const hideActions = cardActionsHidden\(\)/);
  assert.match(list, /xjc-card-wrap is-actions-hidden/);
  assert.match(list, /xjc-card-utility-float/);
  assert.match(list, /is-with-utility/);
  assert.match(list, /if \(hideActions\)[\s\S]*return html\('article'[\s\S]*utility/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-card-wrap\s*\{[^}]*position:\s*relative/);
  assert.match(css, /\.xjc-card-utility-float\s*\{[^}]*position:\s*absolute[^}]*right:\s*6px[^}]*bottom:\s*7px/);
  assert.match(css, /\.xjc-card-row\.is-with-utility\s*\{[^}]*padding-right:\s*78px/);
});

test('background render and reopen keep list scroll position', () => {
  const render = section('function render()', 'function renderLogin');
  assert.match(render, /const previousList = panel\.querySelector\('\[data-list\]'\)/);
  assert.match(render, /listScrollTop = previousList\.scrollTop/);
  const list = section('function renderList', 'function clearSession');
  assert.match(list, /list\.scrollTop = listScrollTop/);
  const sync = section('async function syncPlays', 'async function openPlay');
  assert.match(sync, /finally[\s\S]*render\(\)/);
});

test('theme button switches between tavern dark and light modes', () => {
  assert.match(source, /themeMode: \['tavern', 'dark', 'light'\]\.includes\(value\?\.themeMode\) \? value\.themeMode : 'tavern'/);
  assert.match(source, /function themeMode\(\)/);
  assert.match(source, /function setThemeMode\(mode\)/);
  assert.match(source, /function isTavernLightTheme\(\)/);
  assert.match(source, /function applyTheme\(\)/);
  assert.match(source, /xjc-theme-\$\{mode\}/);
  const render = section('function render()', 'function renderLogin');
  assert.match(render, /applyTheme\(\)/);
  assert.match(render, /toggle-theme-menu/);
  assert.match(render, /theme-mode/);
  assert.match(render, /'tavern', 'fa-circle-half-stroke', '跟随酒馆'/);
  assert.match(render, /'dark', 'fa-moon', '深色'/);
  assert.match(render, /'light', 'fa-sun', '浅色'/);
  const handler = section("else if (action === 'toggle-theme-menu'", "else if (action === 'toggle-card-actions'");
  assert.match(handler, /themeMenuOpen = !themeMenuOpen/);
  assert.match(handler, /preferenceMenuOpen = false/);
  assert.match(source, /else if \(action === 'theme-mode'\)[\s\S]*setThemeMode\(button\.dataset\.themeMode \|\| 'tavern'\)/);
  assert.match(source, /const onTheme = \(\) => applyTheme\(\)/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-root\.xjc-theme-tavern\.xjc-tavern-light\s*\{/);
  assert.match(css, /\.xjc-root\.xjc-theme-dark\s*\{[^}]*--xjc-panel:\s*#242225/);
  assert.match(css, /\.xjc-root\.xjc-theme-light\s*\{[^}]*--xjc-panel:\s*#faf9f7[^}]*--xjc-text:\s*#242226/);
  assert.match(css, /\.xjc-theme-menu\s*\{[^}]*position:\s*absolute[^}]*right:\s*0/);
  assert.match(css, /\.xjc-theme-menu-item/);
});

test('plugin lifecycle invalidates async work and removes entry points', () => {
  assert.match(source, /sessionGeneration \+= 1;[\s\S]*detailRequestGeneration \+= 1;[\s\S]*abortDownload\(\)/);
  assert.match(source, /function dispose\(\)/);
  assert.match(source, /root = null;[\s\S]*panel = null/);
});

test('stale static bundles fall back to the API version check for new plays', () => {
  const apiSnapshot = section('async function fetchApiSnapshot', 'async function mergePendingPlays');
  assert.match(apiSnapshot, /api\.plays\(Boolean\(options\.fresh\)\)/);
  assert.match(apiSnapshot, /fetchPlayContents\(/);
  assert.match(apiSnapshot, /playMetaSignature\(old\) !== playMetaSignature\(play\)/);
  const sync = section('async function syncPlays', 'async function openPlay');
  assert.match(sync, /String\(entry\.version\) !== String\(check\.version\)/);
  assert.match(sync, /fetchApiSnapshot\(check\.version, \{ fresh: check\.fresh \}\)/);
  assert.match(sync, /hasPlayChanges\(allPlays, nextPlays\)/);
  assert.match(source, /function fetchManifest\(/);
  assert.match(source, /contents: \(ids\) => request\('\/api\/plays\/contents'/);
});

test('bookmark view cards provide a locate button that jumps back to the list position', () => {
  const list = section('function renderList', 'function clearSession');
  assert.match(list, /preferenceView === 'bookmarks'/);
  assert.match(list, /iconButton\('locate-play', 'fa-location-crosshairs', '在全部列表中定位', false, id\)/);
  assert.match(list, /has-float-locate/);
  const locate = section('function locatePlayInList', 'function cardIcon');
  assert.match(locate, /preferenceView = 'all'/);
  assert.doesNotMatch(locate, /categoryFilter = ''/);
  assert.doesNotMatch(locate, /authorFilter = ''/);
  assert.doesNotMatch(locate, /searchText = ''/);
  assert.doesNotMatch(locate, /setSortMode/);
  assert.match(locate, /currentPage = Math\.floor\(index \/ pageSize\) \+ 1/);
  assert.match(locate, /list\.scrollTop \+=/);
  assert.match(locate, /xjc-card-locate-flash/);
  assert.match(source, /else if \(action === 'locate-play'\)[\s\S]*locatePlayInList\(button\.dataset\.playId\)/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-card-locate-flash \.xjc-card/);
  assert.match(css, /@keyframes xjc-card-locate-flash/);
  assert.match(css, /has-float-locate/);
});

test('header sort button cycles created/updated time in both directions and persists locally', () => {
  assert.match(source, /const DEFAULT_SORT_MODE = 'createdDesc'/);
  assert.match(source, /id: 'createdDesc', field: 'createdAt', direction: 'desc'/);
  assert.match(source, /id: 'createdAsc', field: 'createdAt', direction: 'asc'/);
  assert.match(source, /id: 'updatedDesc', field: 'updatedAt', direction: 'desc'/);
  assert.match(source, /id: 'updatedAsc', field: 'updatedAt', direction: 'asc'/);
  assert.match(source, /sortMode: SORT_MODE_IDS\.includes\(value\?\.sortMode\) \? value\.sortMode : DEFAULT_SORT_MODE/);
  assert.match(source, /function sortMode\(\)/);
  assert.match(source, /function setSortMode\(mode\)/);
  assert.match(source, /function nextSortMode\(\)/);
  assert.match(source, /function sortPlays\(items\)/);
  const visible = section('function visiblePlays', 'function categories');
  assert.match(visible, /return sortPlays\(allPlays\.filter\(/);
  const render = section('function render()', 'function renderLogin');
  assert.match(render, /const currentSort = sortModeInfo\(\)/);
  assert.match(render, /'data-action': 'cycle-sort'/);
  assert.match(render, /'data-sort-mode': currentSort\.id/);
  assert.match(render, /showListTools \? sortButton : null/);
  assert.match(source, /else if \(action === 'cycle-sort'\)[\s\S]*setSortMode\(nextSortMode\(\)\)[\s\S]*currentPage = 1[\s\S]*render\(\)/);
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.xjc-icon-button\.xjc-sort-button\s*\{/);
});

test('floating ball captures pointer during drag', () => {
  const drag = section('function makeBallDraggable', 'function removeBall');
  assert.match(drag, /floatingBall\.setPointerCapture\?\.\(event\.pointerId\)/);
});

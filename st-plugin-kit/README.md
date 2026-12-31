# STPluginKit — SillyTavern 插件通用 UI 套件

从「不知名小剧场」插件里抽出的、**可直接复制进任意酒馆插件复用**的通用部分：
主题切换（跟随酒馆 / 深色 / 浅色）、悬浮球（可拖拽）、魔法棒入口、设置折叠抽屉、
视口根容器 + 面板骨架、分层返回历史、聊天输入框桥接。

同时适配 **原版 SillyTavern 1.15+** 与 **TauriTavern**（只用到两方都有的 DOM 钩子，不依赖酒馆内部 JS 模块）。

## 目录

```text
st-plugin-kit/
├── README.md
├── css/
│   └── kit.css                 # 主题变量 + 根容器/面板 + 悬浮球 + 菜单 + 抽屉控件
├── js/
│   ├── dom.js                  # html() 创建器（其余模块依赖）
│   ├── theme.js                # 主题模式 + 跟随检测 + 主题下拉菜单
│   ├── overlay.js              # 全视口根容器、面板骨架、外部点击判定
│   ├── floating-ball.js        # 可拖拽悬浮球（位置持久化）
│   ├── wand.js                 # 魔法棒（#extensionsMenu）入口，自动等待菜单渲染
│   ├── settings-drawer.js      # 设置折叠抽屉（#extensions_settings2 / #extensions_settings）
│   ├── history.js              # 分层历史栈（手机返回键逐层关闭）
│   └── chat-bridge.js          # 填入 / 发送到酒馆聊天输入框
└── docs/
    └── lessons.md              # 踩坑与适配经验（不可直接复用的部分）
```

## 依赖关系

```mermaid
flowchart LR
  dom[dom.js] --> overlay[overlay.js]
  dom --> theme[theme.js]
  dom --> ball[floating-ball.js]
  dom --> wand[wand.js]
  dom --> drawer[settings-drawer.js]
  overlay --> history[history.js]
  theme --> chat[chat-bridge.js]
```

`history.js`、`chat-bridge.js` 无依赖；`floating-ball.js` 需要在 `overlay.js` 创建 root 之后挂载。

## 接入步骤（新插件）

1. 复制 `js/`、`css/` 到插件目录。本套件用全局命名空间 `window.STPluginKit` 挂载（不是 ES Module），推荐用 `dependencies` 让酒馆按顺序加载：

```json
{
  "display_name": "我的插件",
  "loading_order": 10,
  "js": "index.js",
  "css": "style.css",
  "author": "you",
  "version": "0.1.0",
  "minimum_client_version": "1.15.0",
  "dependencies": [
    "st-plugin-kit/js/dom.js",
    "st-plugin-kit/js/theme.js",
    "st-plugin-kit/js/overlay.js",
    "st-plugin-kit/js/floating-ball.js",
    "st-plugin-kit/js/wand.js",
    "st-plugin-kit/js/settings-drawer.js",
    "st-plugin-kit/js/history.js",
    "st-plugin-kit/js/chat-bridge.js"
  ]
}
```

   若环境不支持 `dependencies`（个别酒馆前端版本不认该字段），就保留 `"js": "index.js"` 为单个入口，在每个 js 文件顶部/底部做动态 `import()` 或把 8 个文件按上面顺序拼进同一个 IIFE（这些文件只是往 `window.STPluginKit` 挂函数，互不冲突，顺序仅 `dom.js` 必须最先）。

2. `style.css` 里引入：`@import url('./st-plugin-kit/css/kit.css');`（或直接复制 `kit.css` 内容）。
3. `index.js` 的骨架：

```js
(() => {
  'use strict';
  const K = window.STPluginKit;
  const { html } = K;
  const DISPLAY_NAME = '我的插件';
  let overlay, ball, wand, drawer, nav, theme;
  let menuOpen = false;

  function render() {
    theme.apply();                       // 每次重渲染都重新应用主题类（面板可能被重建）
    overlay.panel.replaceChildren(
      html('div', { class: 'stk-header' }, [
        html('span', { class: 'stk-world', text: DISPLAY_NAME }),
        K.renderThemeMenu(theme, {
          open: menuOpen,
          onToggle: () => { menuOpen = !menuOpen; render(); },
          onSelect: () => { menuOpen = false; render(); },
        }),
        html('button', { class: 'stk-icon-button stk-close-button', type: 'button', 'aria-label': '关闭', onclick: () => nav.close() }, [html('span', { text: '×' })]),
      ]),
      // ... 业务内容
    );
  }

  function openPanel() {
    overlay.panel.hidden = false;
    ball.hide();
    if (!nav.depth()) nav.push('panel');
    render();
  }

  function init() {
    overlay = K.createOverlay({ rootId: 'my-root', panelLabel: DISPLAY_NAME });
    theme = K.createTheme({ storageKey: 'my.theme' });
    theme.bind();
    ball = K.createFloatingBall({ id: 'my-ball', label: DISPLAY_NAME, storageKey: 'my.ball', onOpen: openPanel });
    ball.mount(overlay.root);
    wand = K.createWandEntry({ id: 'my-wand-entry', label: DISPLAY_NAME, icon: 'fa-puzzle-piece', onOpen: openPanel });
    wand.mount();
    nav = K.createHistoryStack({
      onChange: (layers) => { if (!layers.length) { /* 离开所有子层 */ } },
      onExit: () => { overlay.panel.hidden = true; ball.show(); },
    });
    nav.bind();
    drawer = K.createSettingsDrawer({ id: 'my-settings', title: DISPLAY_NAME, storageKey: 'my.settings-collapsed' });
    drawer.mount([/* 设置项 */]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
```

## 各模块 API

### `html(tag, attrs, children)`
`text` 写 `textContent`；`class` 写 `className`；`onclick`/`onchange` 等 `on*` 函数绑定事件；`false`/`null`/`undefined` 跳过；`true` 写空属性。

### `createTheme({ storageKey, defaultMode })`
返回 `{ mode(), setMode('tavern'|'dark'|'light'), apply(), bind() }`。
- `apply()`：给所有 `.stk-root` / `.stk-settings` 加 `stk-theme-<mode>`；跟随酒馆且酒馆为浅色时加 `stk-tavern-light`。
- `bind()`：监听 `window` 的 `theme-updated` 事件，返回解绑函数。**酒馆切换主题时不会重绘插件 DOM，但会派发该事件。**
- `renderThemeMenu(theme, { open, onToggle, onSelect })`：生成主题按钮 + 下拉菜单节点，菜单状态由调用方维护。

### `createOverlay({ rootId, panelLabel, hidden })`
返回 `{ root, panel }`。`root` 是铺满视口的 `fixed` 容器（`pointer-events:none`），`panel` 在其内居中以 `position:relative` 定位。**所有浮层（球、面板）都放进 `root`，不要用 `position:fixed`。**
`onOutsideClick({ panel, ignore, onClick })`：点击 panel 与 ignore（如悬浮球、魔法棒元素）之外时回调。

### `createFloatingBall({ id, label, icon, position, storageKey, clickTolerance, onOpen })`
返回 `{ mount(root), hide(), show(), destroy(), element() }`。拖拽后位置写入 `storageKey`；拖拽超过 `clickTolerance` 像素不触发 `onOpen`；用 Pointer Events + `setPointerCapture`，鼠标/触屏通用。

### `createWandEntry({ id, label, icon, onOpen })`
返回 `{ mount(), unmount(), element() }`。写入 `#extensionsMenu`（酒馆「魔法棒」/扩展菜单），类名沿用酒馆原生 `list-group-item flex-container flexGap5` + `extensionsMenuExtensionButton`，自动继承酒馆行高和样式。菜单不存在时用 `MutationObserver` 等待。

### `createSettingsDrawer({ id, title, storageKey, collapsed, onChange, onClick })`
返回 `{ mount(children), setContent(children), destroy(), element(), isCollapsed() }`。写入 `#extensions_settings2`（旧版回退 `#extensions_settings`）。折叠头用酒馆原生 `inline-drawer-toggle inline-drawer-header` + `fa-circle-chevron-right/down`；点击时 `stopPropagation()`（酒馆在 document 上也有委托，见 lessons）。

### `createHistoryStack({ ownerId, onChange, onExit })`
返回 `{ bind(), push(layer), back(), close(), depth(), list() }`。每进一层 `pushState` 一个带 owner/depth 的状态；系统返回逐层弹出；`close()` 一次性 `history.go(-n)` 回滚。**只处理返回，不支持前进重开。**

### `fillChatInput(text)` / `sendChatMessage(text)` / `getChatInput()`
优先用酒馆 `chatInput` 上下文对象，回退 `#send_textarea` / `textarea[name="send_textarea"]` / `[contenteditable="true"]`；写入走原型 `value` setter 并派发 `input`/`change`/`keyup`。`sendChatMessage` 优先 `chatInput.send(text, { forceChId })`，回退点击 `#send_but`。

## 替换清单（换插件时改这些）

| 位置 | 改成 |
| --- | --- |
| `rootId` / 元素 `id` / `data-*` 标记 | 你的插件前缀，避免与其它插件冲突 |
| `storageKey` | 你的插件前缀（`my.theme`、`my.ball`…） |
| `DISPLAY_NAME`、菜单 `icon`（FontAwesome 类名） | 你的插件名与图标 |
| `--stk-panel` 等深/浅色值 | 可选，想更贴合品牌色时调整 |
| 悬浮球 `icon` SVG | 可选，留空用默认星形图标 |
| `min z-index` | 套件用 10000、菜单 20；酒馆弹窗更高时按需上调 |

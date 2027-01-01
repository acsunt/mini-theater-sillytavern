# 小剧场插件制作经验（不可直接复用的部分）

提炼自「不知名小剧场」插件（v0.2.x，原版 SillyTavern 1.15+ 与 TauriTavern 双端验证）的踩坑记录。
能直接复用的代码在 `../js`、`../css`；下面是换插件时仍需注意的**适配原则与必须改动的点**。

## 1. 视口锚定：别用 `position: fixed` + `translate(-50%,-50%)`

- 原版酒馆或主题会给祖先加 `transform`/`filter`/`perspective`，`fixed` 会相对那个祖先定位，面板跑到角落或半截出屏。
- 解决：建一个 `position:fixed; inset:0` 的全视口 `.stk-root`（挂 `document.body`），里面**全用 `position:absolute` / 相对定位**：面板靠 flex 居中，悬浮球靠 `right/bottom` 绝对定位。
- `.stk-root` 设了 `pointer-events:none`，子元素再 `auto`；`transform/perspective/filter: none !important` 是被动防御。
- `max-height` 用 `100dvh` 并带 `100vh` 回退；移动端加 `env(safe-area-inset-bottom)`。

## 2. 魔法棒入口

- 酒馆的扩展菜单容器是 `#extensionsMenu`；不要用 `ctx.actions.register(..., { place: 'wand' })`——不同版本/前端（原版、TauriTavern）提供的 action API 不一致或不存在。
- 菜单项直接用酒馆原生类：`list-group-item flex-container flexGap5` + 图标 `fa-solid <icon> extensionsMenuExtensionButton`，外观随酒馆主题自动对齐，不要自造 `extension_container` + `menu_button` 包一层（曾出现行高/颜色错位）。
- 脚本加载时菜单可能还没渲染：用 `MutationObserver(document.body, { childList: true, subtree: true })` 等待，挂上后 `disconnect`；再次启用/禁用时重新挂载。

## 3. 设置折叠（inline-drawer）

- 容器放 `#extensions_settings2`，旧版回退 `#extensions_settings`。
- 折叠头的类名必须是酒馆原生的 `inline-drawer-toggle inline-drawer-header`，图标 `inline-drawer-icon fa-solid fa-circle-chevron-right/down`，内容 `inline-drawer-content`；否则样式和酒馆其它设置项不一致。
- **点击折叠头要 `event.stopPropagation()`**：酒馆在 document 上同样委托 `inline-drawer-toggle`，不拦会触发两次/状态错乱。
- 折叠状态同时写 `hidden` 属性和 `style.display`（酒馆 CSS 可能覆盖 `[hidden]`），并持久化到酒馆扩展设置（`ctx.extensionSettings[MODULE]`）或 localStorage。

## 4. 设置持久化

- 优先写 `ctx.extensionSettings[MODULE]` 然后 `ctx.saveSettingsDebounced?.()`，读取时与 `DEFAULT_SETTINGS` 合并，嵌套对象（如悬浮球位置）要单独做浅合并。
- 跨版本兼容：`context()` 用 `window.SillyTavern?.getContext?.() ?? {}`，所有酒馆 API 都当可选存在。

## 5. 主题跟随

- 酒馆切主题不重绘插件 DOM，监听 `window` 的 `theme-updated` 事件即可实时同步。
- 「是否浅色」靠 `getComputedStyle(document.body)` 的 `--SmartThemeBodyColor`（文字色）亮度判断：**亮度 < 0.55 是深色字 = 浅色主题**。读不到时回退 `styles.color`。
- 只映射酒馆的 `--SmartThemeBlurTintColor` / `--SmartThemeBodyColor` / `--SmartThemeQuoteColor` / `--SmartThemeBorderColor` / `--SmartThemeEmColor` 五个变量；深/浅强制模式用写死的色值（不引酒馆变量），否则浅色主题下文字会被酒馆变量染成浅色。
- 面板底色要 `!important` + `::before` 兜底，且不透明（`opacity:1`）；半透明会被酒馆聊天区域的背景/反色样式透出来。
- 主题模式存用户偏好（localStorage 或 preferences），默认 `tavern`。

## 6. 手机返回键 / 历史栈

- 每打开一层（面板、详情、子视图）就 `history.pushState({ owner, layer, depth })`；`popstate` 里按 `event.state.depth` 回退层数。
- 状态里带 `owner`（每次脚本实例化随机生成）和 `depth`：只认自己的状态，否则说明已退回酒馆页面历史，直接关面板。
- `close()` 时一次性 `history.go(-depth)`，并设 `historyTransitionPending` 忽略随之而来的那一次 `popstate`，避免重复关闭。
- **不要用 `history.back()` 配合布尔标记逐层关**（曾出现关闭时才多弹一层或误触发酒馆其它 popstate 监听）；也不支持前进重开。
- 全量重渲染（`replaceChildren`）时先记 `list.scrollTop`，渲染后恢复，否则标记/筛选操作会跳回顶部。

## 7. 聊天输入框 / 发送

- 原版上下文 `ctx.chatInput` 可能是 jQuery 包装，也可能是原生元素：`ctx.chatInput?.jquery ? ctx.chatInput[0] : ctx.chatInput`。
- 候选元素要排除：本插件面板内的 textarea、`hidden`/`disabled`/`aria-hidden`/`display:none` 的元素。
- 写 textarea 用**原型上的 `value` setter**（`HTMLTextAreaElement.prototype`），直接赋值框架监听不到；随后派发 `input`(InputEvent) + `change` + `keyup`。
- 发送优先 `ctx.chatInput.send(text, { forceChId: ctx.chatId })`，没有则填入后点 `#send_but`；发送前用 `ctx.isGenerating?.()` 拦住生成中状态。

## 8. 网络与 TauriTavern 代理（跨端通用经验）

- TauriTavern 可通过宿主同源 `/proxy/<encodeURIComponent(完整URL)>` 访问外部接口。检测方式：`window.__TAURITAVERN__ || window.__TAURI__ || window.__TAURI_INTERNALS__` 任一存在，再对公开接口探测 `/proxy/` 是否返回 JSON。
- 探测结果缓存；代理失败回退直连并提示「检查网络、网站地址或跨域/代理配置」；用户修改网站地址时重置探测与登录会话，避免把旧站 token 发往新站。
- 原版酒馆跨域需服务端 CORS，不能用 `no-cors`。
- 修改设置里的 URL 时校验协议（仅 http/https）且拒绝带用户名密码的 URL。

## 9. 生命周期与重载

- 脚本开头先清理上一实例：`previousInstance?.dispose?.()` + 移除自己前缀的残留 DOM（酒馆热重载会重新执行脚本）。
- 全局只暴露 `window.<Namespace> = { init, dispose }`；所有 `document`/`window` 监听、`MutationObserver`、`history` 状态在 `dispose()` 里清理。
- 异步请求回来先校验 `disposed`、会话代数（`sessionGeneration`）和节点是否仍在文档中，再写 DOM；下载用 `AbortController` 在关闭时中止。
- 面板用 `panel.hidden` 切换而不是销毁重建，状态（输入、滚动位置、已加载数据）得以保留；需要重建时用 `createOverlay` 再挂事件。

## 10. 其它样式细节

- 面板内 `button` 常被酒馆全局按钮样式染色：关键文字/底色用 `!important` 或更高特异性，或给按钮设 `color: inherit`。
- 可滚动内容容器统一 `overscroll-behavior: contain`、`touch-action: pan-y`、`-webkit-overflow-scrolling: touch`，防止滚动穿透到聊天区。
- 悬浮球拖拽用 Pointer Events（兼容触屏），拖拽判定阈值 ~4px，拖完抑制一次 click；位置存 `right/bottom` 并限制在视口内（最小 8px）。
- 下拉菜单绝对定位在头部按钮下方（`top: calc(100% + 4px)`），同时关掉其它菜单；监听 document 点击用 `composedPath()` 判断是否在 `.stk-menu-wrap` 内。
- 图标优先 FontAwesome（酒馆已加载）或内联 SVG，不引外部依赖。
- `manifest.json` 的 `minimum_client_version` 按实际用到的最小版本填（本套件用到的都是 1.15+ 已有能力）。

## 11. 悬浮球图标要按插件功能自绘

- 不要直接用套件里的默认图标（星星/通用符号），每个插件应根据自身功能重新画一个专属的内联 SVG 图标，让用户一眼看出入口是干什么的。
- 图标用 `viewBox="0 0 48 48"`、`fill="none" stroke="currentColor"`、`stroke-width` 2~2.5、`stroke-linecap/linejoin="round"`，尺寸交给 CSS（约 24~26px），自动跟随主题文字色；不引外部图片或图标库。绘制时注意在 48 网格内留出约 6~8 的安全边距，小尺寸下描边仍清晰。
- 原项目「不知名小剧场」的悬浮球用的是「场记板 + 播放三角」的组合线稿，可作参考。

## 12. 扩展设置里的「文字 + 下拉框/输入框」行布局

- 扩展列表（`#extensions_settings2` / `#extensions_settings`）中的设置行保持一行横排：左侧说明文字横向排列、不换行不竖排，右侧下拉框/输入框保持较短的合适宽度，不要被拉成整行。
- 行容器用 `display: flex; align-items: center; gap: 8px`；左侧文字 `flex: 1 1 auto; min-width: 0; white-space: nowrap`（或允许在极窄屏省略号），右侧控件 `flex: 0 0 auto` 并设固定上限宽度（如输入框 `width: min(240px, 100%); max-width: 240px; box-sizing: border-box`，下拉框按选项内容给 `min-width` 而不设 100%）。
- 避免用 `display: grid` 等分列或给控件 `flex: 1`/`width: 100%`，否则文字被挤成竖排或控件占满整行。

## 13. 测试写法（参考原项目 `test/index.test.js`）

原项目用 `node --test` 对 `index.js` / `style.css` 做**源码正则断言**（无 DOM 环境）。抽到套件后同样的断言应针对 `st-plugin-kit/js/*.js` 和 `css/kit.css`，可作为回归保护；真正验证交互仍需在酒馆里加载。若要把测试迁进套件，建议用 jsdom 或 Playwright 做行为测试而不是继续堆源码正则。

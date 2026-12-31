/*
 * 视口根容器 + 面板骨架 + 外部点击判定。
 * 依赖：js/dom.js（STPluginKit.html）；css/kit.css 的 .stk-root / .stk-panel。
 *
 * 用法：
 *   const { root, panel } = STPluginKit.createOverlay({ rootId: 'my-root', panelLabel: '我的面板' });
 *   root.append(ball.el);          // 悬浮球等浮层都挂在 root 里（CSS 用 absolute 定位）
 *   panel.hidden = false;          // 打开；关闭时 panel.hidden = true
 *   const unbind = STPluginKit.onOutsideClick({ panel, ignore: [ball.el, wand.el], onClick: () => nav.close() });
 *
 * 面板内部结构（header、内容、滚动列表）由业务自己渲染，见仓库根目录 index.js 的 render* 函数。
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});

  // 全视口 fixed 根容器：内部面板/悬浮球统一以它为定位基准，避免宿主祖先的 transform/filter 破坏 fixed
  function createOverlay({ rootId = 'stk-root', panelLabel = '插件面板', hidden = true } = {}) {
    document.getElementById(rootId)?.remove();
    const root = K.html('div', { id: rootId, class: 'stk-root' });
    const panel = K.html('section', {
      class: 'stk-panel',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': panelLabel,
    });
    if (hidden) panel.hidden = true;
    root.append(panel);
    document.body.append(root);
    return { root, panel };
  }

  // 点击 panel 与 ignore 列表之外时回调；用 composedPath 兼容 Shadow DOM 与重排后的节点
  function onOutsideClick({ panel, ignore = [], onClick = () => {} } = {}) {
    const inside = (node, path) => Boolean(node && path.includes(node));
    const handler = (event) => {
      if (!panel || panel.hidden) return;
      const path = event.composedPath?.() || [];
      if (inside(panel, path) || ignore.some((node) => inside(node, path))) return;
      onClick(event, path);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }

  K.createOverlay = createOverlay;
  K.onOutsideClick = onOutsideClick;
})(window);

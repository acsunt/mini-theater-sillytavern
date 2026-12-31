/*
 * 可拖拽悬浮球（Canvas 里是「悬浮球」）。
 * 依赖：js/dom.js；必须在 createOverlay() 之后创建，球会 append 进 root（CSS 用 absolute 定位）。
 *
 * 用法：
 *   const ball = STPluginKit.createFloatingBall({
 *     id: 'my-floating-ball',
 *     label: '我的插件',
 *     icon: '<svg viewBox="0 0 48 48">...</svg>',   // 内部 SVG，跟随 currentColor
 *     position: { right: 20, bottom: 24 },          // 右/下偏移，拖拽后持久化
 *     storageKey: 'my-plugin.ball-position',        // 省略时用内存位置
 *     clickTolerance: 4,                            // 移动超过该像素数视为拖拽，不触发 click
 *     onOpen: () => openPanel(),
 *   });
 *   ball.mount(root);   // 面板打开时 ball.hide()，关闭时 ball.show()
 *   ball.destroy();
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});
  const DEFAULT_ICON = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5 28.8 16.2 41 17.3 31.8 25.3 34.6 37.2 24 31 13.4 37.2 16.2 25.3 7 17.3 19.2 16.2Z"/><path d="M18 21h12M18 26h8"/></svg>';

  function readStored(key, fallback) {
    if (!key) return fallback;
    try {
      const value = JSON.parse(global.localStorage.getItem(key) || 'null');
      if (value && Number.isFinite(Number(value.right)) && Number.isFinite(Number(value.bottom))) {
        return { right: Number(value.right), bottom: Number(value.bottom) };
      }
    } catch { /* ignore */ }
    return fallback;
  }

  function createFloatingBall({
    id = 'stk-floating-ball',
    label = '插件',
    icon = DEFAULT_ICON,
    position = { right: 20, bottom: 24 },
    storageKey = '',
    clickTolerance = 4,
    onOpen = () => {},
  } = {}) {
    let el = null;
    let pos = readStored(storageKey, { ...position });

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function applyPosition() {
      if (!el) return;
      el.style.right = `${Math.max(8, pos.right)}px`;
      el.style.bottom = `${Math.max(8, pos.bottom)}px`;
    }

    function persist() {
      if (!storageKey) return;
      try { global.localStorage.setItem(storageKey, JSON.stringify(pos)); } catch { /* ignore */ }
    }

    function mount(host) {
      if (el?.isConnected) return;
      document.getElementById(id)?.remove();
      el = K.html('button', {
        id,
        class: 'stk-floating-ball',
        type: 'button',
        'aria-label': `打开${label}`,
        title: label,
      });
      el.innerHTML = icon;
      applyPosition();

      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let startRight = 0;
      let startBottom = 0;

      const start = (event) => {
        dragging = true;
        moved = false;
        startX = event.clientX;
        startY = event.clientY;
        const rect = el.getBoundingClientRect();
        startRight = global.innerWidth - rect.right;
        startBottom = global.innerHeight - rect.bottom;
        el.classList.add('is-dragging');
        // 指针捕获：手指/鼠标移出球体后仍能收到 move/up
        try { el.setPointerCapture?.(event.pointerId); } catch { /* ignore */ }
        event.preventDefault();
      };
      const move = (event) => {
        if (!dragging) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (Math.abs(dx) + Math.abs(dy) > clickTolerance) moved = true;
        const rect = el.getBoundingClientRect();
        pos = {
          right: clamp(startRight - dx, 8, Math.max(8, global.innerWidth - rect.width - 8)),
          bottom: clamp(startBottom - dy, 8, Math.max(8, global.innerHeight - rect.height - 8)),
        };
        applyPosition();
      };
      const end = () => {
        if (!dragging) return;
        dragging = false;
        el.classList.remove('is-dragging');
        if (!moved) return;
        persist();
        // 拖拽结束浏览器仍会派发一次 click：临时抑制，避免误触打开面板
        el.dataset.suppressClick = '1';
        global.setTimeout(() => { if (el) delete el.dataset.suppressClick; }, 0);
      };
      const clickCapture = (event) => {
        if (el.dataset.suppressClick) event.stopImmediatePropagation();
      };

      el.addEventListener('pointerdown', start);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('click', clickCapture, true);
      el.addEventListener('click', onOpen);

      (host || document.body).append(el);
    }

    return {
      mount,
      hide() { if (el) el.hidden = true; },
      show() { if (el) el.hidden = false; },
      destroy() { el?.remove(); el = null; },
      element: () => el,
    };
  }

  K.createFloatingBall = createFloatingBall;
})(window);

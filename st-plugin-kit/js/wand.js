/*
 * 魔法棒（扩展菜单 #extensionsMenu）入口。
 * 依赖：js/dom.js；宿主必须渲染 #extensionsMenu（原版 SillyTavern / TauriTavern / 其他酒馆前端都提供）。
 *
 * 用法：
 *   const wand = STPluginKit.createWandEntry({
 *     id: 'my-wand-entry',         // data-* 标记，用于防重
 *     label: '我的插件',
 *     icon: 'fa-puzzle-piece',     // FontAwesome 类名，酒馆自带
 *     onOpen: () => openPanel(),
 *   });
 *   wand.mount();     // 菜单还没渲染时自动用 MutationObserver 等待
 *   wand.unmount();   // 禁用 / 卸载时
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});

  function createWandEntry({ id = 'stk-wand-entry', label, icon = 'fa-puzzle-piece', onOpen = () => {} } = {}) {
    let entry = null;
    let observer = null;

    function mount() {
      if (entry?.isConnected) return;
      const menu = document.querySelector('#extensionsMenu');
      if (!menu) {
        // 菜单可能晚于插件脚本渲染（或酒馆刷新过菜单），持续等待
        observer ??= new MutationObserver(mount);
        observer.observe(document.body, { childList: true, subtree: true });
        return;
      }
      observer?.disconnect();
      observer = null;
      menu.querySelector(`[data-${id}]`)?.remove();
      entry = K.html('div', {
        class: 'list-group-item flex-container flexGap5',
        [`data-${id}`]: 'true',
        role: 'button',
        tabindex: '0',
        title: `打开${label}`,
        'aria-label': `打开${label}`,
        onclick: onOpen,
        onkeydown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen();
          }
        },
      }, [
        K.html('div', { class: `fa-solid ${icon} extensionsMenuExtensionButton`, 'aria-hidden': 'true' }),
        K.html('span', { text: label }),
      ]);
      menu.append(entry);
    }

    function unmount() {
      entry?.remove();
      entry = null;
      observer?.disconnect();
      observer = null;
    }

    return { mount, unmount, element: () => entry };
  }

  K.createWandEntry = createWandEntry;
})(window);

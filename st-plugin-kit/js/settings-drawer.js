/*
 * 扩展设置抽屉（折叠的 inline-drawer）。
 * 依赖：js/dom.js；css/kit.css（.stk-settings* 样式）。
 *
 * 在酒馆「扩展」页的 #extensions_settings2（新）或 #extensions_settings（旧）里插入一个可折叠设置块。
 * 与酒馆原生 inline-drawer 风格一致：inline-drawer / inline-drawer-toggle / inline-drawer-header /
 * inline-drawer-icon fa-solid fa-circle-chevron-{right,down} / inline-drawer-content。
 *
 * 用法：
 *   const drawer = STPluginKit.createSettingsDrawer({
 *     id: 'my-plugin-settings',                 // 容器 id，防重
 *     title: '我的插件',
 *     storageKey: 'my-plugin.settings-collapsed', // 折叠状态持久化，省略则用内存
 *     collapsed: false,
 *     onChange(event) {                         // change 事件（输入框/复选框改动）
 *       const key = event.target.dataset.setting;
 *       ...
 *     },
 *     onClick(event) { ... },                   // 内容区点击（按钮 data-setting-action）
 *   });
 *   drawer.mount([child1, child2]);             // 内容区子节点（每个元素带 data-setting / data-setting-action）
 *   drawer.setContent([...]);                   // 需要重渲染时
 *   drawer.destroy();                           // 禁用/卸载时
 *
 * 注意：事件在内容区上委托，不要给子节点绑定 onclick；内容区监听器随 replaceChildren 保留。
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});
  const HOST_SELECTOR = '#extensions_settings2, #extensions_settings';

  function readCollapsed(key, fallback) {
    if (!key) return Boolean(fallback);
    try {
      const value = global.localStorage.getItem(key);
      if (value === '1') return true;
      if (value === '0') return false;
    } catch { /* ignore */ }
    return Boolean(fallback);
  }

  function writeCollapsed(key, value) {
    if (!key) return;
    try { global.localStorage.setItem(key, value ? '1' : '0'); } catch { /* ignore */ }
  }

  function createSettingsDrawer({ id = 'stk-settings', title, storageKey = '', collapsed = false, onChange, onClick } = {}) {
    let box = null;
    let expandedContent = null;
    let toggleEl = null;
    let iconEl = null;
    let contentId = `${id}-content`;
    let state = readCollapsed(storageKey, collapsed);

    function sync() {
      if (!box) return;
      box.classList.toggle('stk-settings-collapsed', state);
      if (expandedContent) {
        expandedContent.hidden = state;
        // 酒馆自身样式可能覆盖 [hidden]，同时写 inline display 兜底
        expandedContent.style.display = state ? 'none' : 'block';
      }
      if (iconEl) {
        iconEl.classList.toggle('fa-circle-chevron-right', state);
        iconEl.classList.toggle('fa-circle-chevron-down', !state);
        iconEl.classList.toggle('down', !state);
        iconEl.classList.toggle('up', false);
      }
      toggleEl?.setAttribute('aria-expanded', String(!state));
    }

    function mount(children = []) {
      const host = document.querySelector(HOST_SELECTOR);
      if (!host) return false;
      box = document.querySelector(`#${id}`);
      if (!box) {
        box = K.html('div', { id, class: 'stk-settings' });
        host.append(box);
      }
      box.classList.add('stk-settings', 'inline-drawer');
      toggleEl = K.html('div', {
        class: 'inline-drawer-toggle inline-drawer-header stk-settings-toggle',
        role: 'button',
        tabindex: '0',
        'aria-controls': contentId,
      }, [
        K.html('b', { text: title }),
        K.html('div', { class: 'inline-drawer-icon fa-solid fa-circle-chevron-right stk-settings-chevron' }),
      ]);
      expandedContent = K.html('div', { id: contentId, class: 'inline-drawer-content stk-settings-content' });
      iconEl = toggleEl.querySelector('.inline-drawer-icon');
      box.replaceChildren(toggleEl, expandedContent);

      const toggle = () => {
        state = !state;
        sync();
        writeCollapsed(storageKey, state);
      };
      // 酒馆也在 document 上委托点击 inline-drawer-toggle；必须阻止冒泡，否则会被折叠两次/行为错乱
      toggleEl.addEventListener('click', (event) => {
        event.stopPropagation();
        toggle();
      });
      toggleEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      });

      expandedContent.addEventListener('change', (event) => onChange?.(event));
      expandedContent.addEventListener('click', (event) => onClick?.(event));
      sync();
      setContent(children);
      return true;
    }

    function setContent(children = []) {
      if (!expandedContent) return;
      expandedContent.replaceChildren(...children.filter(Boolean));
      sync();
    }

    function destroy() {
      box?.remove();
      box = null;
      expandedContent = null;
      toggleEl = null;
      iconEl = null;
    }

    return { mount, setContent, destroy, element: () => box, isCollapsed: () => state };
  }

  K.createSettingsDrawer = createSettingsDrawer;
})(window);

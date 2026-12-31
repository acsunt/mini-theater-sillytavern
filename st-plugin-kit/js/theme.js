/*
 * 主题控制：跟随酒馆 / 深色 / 浅色 + 主题下拉菜单。
 * 依赖：js/dom.js（提供 html）；css/kit.css 中的 --stk-* 变量与 .stk-theme-* / .stk-tavern-light / .stk-menu* 样式。
 *
 * 用法：
 *   const theme = STPluginKit.createTheme({ storageKey: 'my-plugin.theme' });
 *   const unbind = theme.bind();            // 监听酒馆 theme-updated 并立即应用到 .stk-root / .stk-settings
 *   theme.setMode('light');                 // 'tavern' | 'dark' | 'light'
 *   theme.mode();
 *   const menu = STPluginKit.renderThemeMenu(theme, { open: false, onToggle, onSelect });
 *
 * 注意：新建了 .stk-root 或 .stk-settings 节点后要再调用一次 theme.apply()。
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});

  const MODES = [
    { id: 'tavern', label: '跟随酒馆', icon: 'fa-circle-half-stroke' },
    { id: 'dark', label: '深色', icon: 'fa-moon' },
    { id: 'light', label: '浅色', icon: 'fa-sun' },
  ];
  const VALID = MODES.map((m) => m.id);
  const HOST_SELECTOR = '.stk-root, .stk-settings';
  const THEME_CLASSES = ['stk-theme-tavern', 'stk-theme-dark', 'stk-theme-light', 'stk-tavern-light', 'stk-follow-theme'];

  function colorLuminance(value) {
    const text = String(value || '').trim();
    const rgb = text.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (rgb) {
      const [r, g, b] = rgb.slice(1, 4).map(Number);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const raw = hex[1].length === 3 ? hex[1].split('').map((ch) => `${ch}${ch}`).join('') : hex[1];
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    return null;
  }

  // 注意：SmartThemeBodyColor 是「正文文字颜色」，深色字 = 浅色主题
  function isTavernLightTheme() {
    try {
      const styles = global.getComputedStyle(document.body);
      const luminance = colorLuminance(styles.getPropertyValue('--SmartThemeBodyColor'))
        ?? colorLuminance(styles.color);
      if (luminance != null) return luminance < 0.55;
    } catch { /* 默认按深色处理 */ }
    return false;
  }

  function createTheme({ storageKey = 'stk.theme', defaultMode = 'tavern' } = {}) {
    const fallback = VALID.includes(defaultMode) ? defaultMode : 'tavern';

    function readStored() {
      try { return global.localStorage.getItem(storageKey); } catch { return null; }
    }

    function mode() {
      const stored = readStored();
      return VALID.includes(stored) ? stored : fallback;
    }

    function apply() {
      const current = mode();
      const light = current === 'tavern' && isTavernLightTheme();
      document.querySelectorAll(HOST_SELECTOR).forEach((host) => {
        host.classList.remove(...THEME_CLASSES);
        host.classList.add(`stk-theme-${current}`);
        host.classList.toggle('stk-follow-theme', current === 'tavern');
        host.classList.toggle('stk-tavern-light', light);
      });
      return current;
    }

    function setMode(next) {
      if (!VALID.includes(next)) return;
      try { global.localStorage.setItem(storageKey, next); } catch { /* 存储不可用时仅本次生效 */ }
      apply();
    }

    function bind() {
      const onChange = () => apply();
      global.addEventListener('theme-updated', onChange);
      apply();
      return () => global.removeEventListener('theme-updated', onChange);
    }

    return { MODES, mode, setMode, apply, bind };
  }

  // 生成「主题按钮 + 下拉菜单」节点；open 由调用方维护并在 onChange/onSelect 后重渲染
  function renderThemeMenu(theme, { open = false, onToggle = () => {}, onSelect = () => {} } = {}) {
    const current = theme.mode();
    const active = MODES.find((m) => m.id === current) || MODES[0];
    return K.html('div', { class: 'stk-menu-wrap' }, [
      K.html('button', {
        class: `stk-icon-button${open ? ' is-active' : ''}`,
        type: 'button',
        'aria-label': `主题：${active.label}`,
        'aria-haspopup': 'menu',
        'aria-expanded': String(open),
        title: `主题：${active.label}`,
        onclick: onToggle,
      }, [K.html('span', { class: `fa-solid ${active.icon}`, 'aria-hidden': 'true' })]),
      open ? K.html('div', { class: 'stk-menu', role: 'menu' }, MODES.map((m) => K.html('button', {
        class: `stk-menu-item${current === m.id ? ' is-active' : ''}`,
        type: 'button',
        role: 'menuitem',
        'aria-pressed': String(current === m.id),
        title: `主题：${m.label}`,
        onclick: () => {
          theme.setMode(m.id);
          onSelect(m.id);
        },
      }, [
        K.html('span', { class: `fa-solid ${m.icon}`, 'aria-hidden': 'true' }),
        K.html('span', { text: m.label }),
      ]))) : null,
    ]);
  }

  K.colorLuminance = colorLuminance;
  K.isTavernLightTheme = isTavernLightTheme;
  K.createTheme = createTheme;
  K.renderThemeMenu = renderThemeMenu;
})(window);

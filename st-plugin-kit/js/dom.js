/*
 * 轻量 DOM 创建器（无依赖，可单独复制）。
 * 用法：html('button', { class: 'stk-icon-button', type: 'button', onclick: fn, 'aria-label': '关闭' }, [html('span', { text: '×' })])
 * 约定：text 写 textContent；class 写 className；onxxx 绑定事件（小写）；false/null/undefined 跳过；true 写空属性。
 * 这是其他模块的基础依赖，请第一个加载。
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});

  function html(tag, attrs = {}, children = []) {
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === 'text') el.textContent = value;
      else if (key === 'class') el.className = value;
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) el.setAttribute(key, value === true ? '' : String(value));
    });
    for (const child of children) if (child != null && child !== false) el.append(child);
    return el;
  }

  K.html = html;
})(window);

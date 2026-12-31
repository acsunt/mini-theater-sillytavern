/*
 * 酒馆聊天输入框桥接：把文本填入聊天输入框 / 发送到当前聊天。
 * 无依赖。兼容原版 SillyTavern 的 #send_textarea 与 contenteditable 输入框、以及 jQuery 包装对象。
 *
 * 用法：
 *   STPluginKit.fillChatInput('要填入的文本');
 *   await STPluginKit.sendChatMessage('要发送的文本');
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});

  const context = () => global.SillyTavern?.getContext?.() ?? {};

  // 排除隐藏/禁用/本插件自己面板内的输入框（面板里也可能有 textarea）
  function isUsableChatElement(input, excludeSelector = '') {
    return input instanceof HTMLElement
      && input.isConnected
      && !input.disabled
      && !input.hidden
      && !(excludeSelector && input.closest(excludeSelector))
      && input.getAttribute('aria-hidden') !== 'true'
      && input.style.display !== 'none'
      && input.style.visibility !== 'hidden';
  }

  function getChatInput({ excludeSelector = '' } = {}) {
    const ctx = context();
    const candidate = ctx.chatInput?.jquery ? ctx.chatInput[0] : ctx.chatInput;
    if (isUsableChatElement(candidate, excludeSelector)) return candidate;
    const selectors = ['#send_textarea', 'textarea[name="send_textarea"]', '[contenteditable="true"]'];
    for (const selector of selectors) {
      const found = [...document.querySelectorAll(selector)]
        .find((el) => isUsableChatElement(el, excludeSelector));
      if (found) return found;
    }
    return null;
  }

  function dispatchInput(input) {
    try {
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: null }));
    } catch {
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' }));
  }

  function fillChatInput(text, options = {}) {
    const input = getChatInput(options);
    if (!input) throw new Error('找不到 SillyTavern 消息输入框。');
    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      // 用原型 setter 写入，绕开框架（Vue/Svelte/jQuery）重写的 value 监听
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (!setter) throw new Error('无法写入 SillyTavern 消息输入框。');
      setter.call(input, text);
    } else if (input.isContentEditable || input.getAttribute('contenteditable') === 'true') {
      input.textContent = text;
    } else {
      throw new Error('找不到可编辑的 SillyTavern 消息输入框。');
    }
    dispatchInput(input);
    input.focus();
  }

  async function sendChatMessage(text, options = {}) {
    const ctx = context();
    if (ctx.isGenerating?.()) throw new Error('当前正在生成，请稍后再发送。');
    if (ctx.chatInput?.send) {
      await ctx.chatInput.send(text, { forceChId: ctx.chatId });
      return;
    }
    fillChatInput(text, options);
    const button = document.querySelector('#send_but');
    if (!button) throw new Error('当前 SillyTavern 版本没有可用的发送接口。');
    button.click();
  }

  K.getChatInput = getChatInput;
  K.fillChatInput = fillChatInput;
  K.sendChatMessage = sendChatMessage;
})(window);

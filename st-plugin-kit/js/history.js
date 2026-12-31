/*
 * 分层历史栈：让手机返回键 / 浏览器后退逐层关闭「子视图 → 详情 → 面板」。
 * 无依赖。
 *
 * 用法：
 *   const nav = STPluginKit.createHistoryStack({
 *     onChange(layers) { ... },       // 剩余层数组：[]、['panel']、['panel','detail'] ...
 *     onExit(fromPopState) { ... },   // 面板已完全关闭；true=系统返回/浏览器后退触发，false=主动 close()
 *   });
 *   const unbind = nav.bind();
 *   nav.push('panel'); nav.push('detail');  // 进入一层
 *   nav.back();                              // 返回一层（如详情页返回按钮）
 *   nav.close();                             // 整个关闭（并回滚所有历史记录）
 *   nav.depth(); nav.list();
 *
 * 只处理后退，不支持浏览器「前进」重新打开界面（收益低、状态复杂）。
 */
(function (global) {
  'use strict';
  const K = (global.STPluginKit = global.STPluginKit || {});
  const STATE_KEY = 'stkHistory';

  function createHistoryStack({ ownerId, onChange, onExit } = {}) {
    const owner = ownerId || `stk-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const layers = [];
    let pending = false; // 主动 history.go(-n) 时忽略随之而来的 popstate

    const isOwn = (state) => Boolean(state && state[STATE_KEY] && state.owner === owner);
    const emit = () => onChange?.([...layers]);

    function push(layer) {
      const state = { [STATE_KEY]: true, owner, layer, depth: layers.length + 1 };
      global.history.pushState(state, '', global.location.href);
      layers.push(layer);
      emit();
    }

    function onPopState(event) {
      if (pending) {
        pending = false;
        return;
      }
      if (!layers.length) return;
      const state = event.state;
      if (!isOwn(state)) {
        // 退到了不属于本插件的页面历史：直接退出，不再操作 history
        layers.length = 0;
        emit();
        onExit?.(true);
        return;
      }
      const depth = Number(state.depth) || 0;
      if (depth >= layers.length) return; // 前进或同一层，不处理
      layers.length = depth;
      emit();
    }

    function close() {
      const depth = layers.length;
      if (!depth) return;
      layers.length = 0;
      emit();
      onExit?.(false);
      pending = true;
      global.history.go(-depth);
    }

    function back() {
      if (layers.length) global.history.back();
    }

    function bind() {
      global.addEventListener('popstate', onPopState);
      return () => global.removeEventListener('popstate', onPopState);
    }

    return {
      bind,
      push,
      back,
      close,
      depth: () => layers.length,
      list: () => [...layers],
    };
  }

  K.createHistoryStack = createHistoryStack;
})(window);

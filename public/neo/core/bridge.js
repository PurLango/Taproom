/**
 * 转接层（bridge）。
 *
 * 设计原则：酒馆原版的页面元素是唯一数据来源。Neo 界面上的每个按钮、选择框都只是
 * “遥控器”——点击时去触发原版元素的点击/修改事件，显示时从原版元素读取状态。
 * 这样原版和插件挂在这些元素上的所有监听器都照常生效，Neo 不保存任何业务状态。
 */

const $ = /** @type {any} */ (window).jQuery;

/**
 * 解析为元素
 * @param {string|Element|null|undefined} target
 * @returns {HTMLElement|null}
 */
export function resolve(target) {
    if (!target) return null;
    if (typeof target === 'string') return document.querySelector(target);
    return target instanceof HTMLElement ? target : null;
}

/**
 * 点击原版元素。使用原生 click()，原版的 jQuery 监听和插件的原生监听都会收到。
 * @param {string|Element} target
 * @returns {boolean} 是否找到并点击
 */
export function clickOriginal(target) {
    const el = resolve(target);
    if (!el) {
        console.warn('[Neo] 转接目标不存在：', target);
        return false;
    }
    el.click();
    return true;
}

/**
 * 修改原版输入框/选择框的值，并按原版的方式派发事件。
 * @param {string|Element} target
 * @param {string} value
 * @param {'change'|'input'|'both'} [eventType]
 */
export function setOriginalValue(target, value, eventType = 'change') {
    const el = resolve(target);
    if (!el) return false;
    if ($) {
        const $el = $(el);
        $el.val(value);
        if (eventType === 'input' || eventType === 'both') $el.trigger('input');
        if (eventType === 'change' || eventType === 'both') $el.trigger('change');
    } else {
        // @ts-ignore
        el.value = value;
        if (eventType !== 'change') el.dispatchEvent(new Event('input', { bubbles: true }));
        if (eventType !== 'input') el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
}

/**
 * 修改下拉框并派发原生 change 事件。
 * 用于用 addEventListener 监听的原版控件（如「连接配置」扩展的 #connection_profiles）：
 * jQuery 的 trigger('change') 不会触发原生监听，原生事件则 jQuery 与原生监听都能收到。
 * @param {string|Element} target
 * @param {string} value
 */
export function selectNative(target, value) {
    const el = resolve(target);
    if (!(el instanceof HTMLSelectElement)) return false;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
}

/**
 * 监听元素的 class 变化
 * @param {Element} el
 * @param {(el: Element) => void} cb
 */
export function observeClass(el, cb) {
    const mo = new MutationObserver(() => cb(el));
    mo.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
    return mo;
}

/**
 * 监听容器子元素增删（插件往原版容器里插按钮时触发）
 * @param {Element} el
 * @param {() => void} cb
 * @param {boolean} [subtree]
 */
export function observeChildren(el, cb, subtree = false) {
    const mo = new MutationObserver(() => cb());
    mo.observe(el, { childList: true, subtree, attributes: subtree, attributeFilter: subtree ? ['class', 'style'] : undefined });
    return mo;
}

/**
 * 读取下拉框的所有选项（含 optgroup 分组）
 * @param {HTMLSelectElement} select
 * @returns {{ value: string, label: string, group: string, selected: boolean, disabled: boolean }[]}
 */
export function readSelectOptions(select) {
    const out = [];
    for (const opt of Array.from(select.options)) {
        if (!opt.value && !opt.textContent?.trim()) continue;
        const group = opt.parentElement instanceof HTMLOptGroupElement ? (opt.parentElement.label || '') : '';
        out.push({
            value: opt.value,
            label: (opt.textContent || opt.value).trim(),
            group,
            selected: opt.selected,
            disabled: opt.disabled,
        });
    }
    return out;
}

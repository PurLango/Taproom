/**
 * Neo 的小型 DOM 工具。只创建 Neo 自己的元素，不改动酒馆原有节点的结构。
 */

/**
 * 创建元素。
 * @param {string} tag 标签名，可带 .class 和 #id，如 'button.neo-btn#neo-x'
 * @param {Record<string, any>} [attrs] 属性；on* 视为事件，dataset/style 支持对象
 * @param {...(Node|string|null|undefined|false)} children 子节点
 * @returns {HTMLElement}
 */
export function h(tag, attrs = {}, ...children) {
    const m = tag.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i);
    const el = document.createElement(m?.[1] || 'div');
    if (m?.[2]) {
        for (const part of m[2].match(/[.#][\w-]+/g) || []) {
            if (part[0] === '.') el.classList.add(part.slice(1));
            else el.id = part.slice(1);
        }
    }
    for (const [key, value] of Object.entries(attrs || {})) {
        if (value === undefined || value === null || value === false) continue;
        if (key.startsWith('on') && typeof value === 'function') {
            el.addEventListener(key.slice(2).toLowerCase(), value);
        } else if (key === 'dataset') {
            Object.assign(el.dataset, value);
        } else if (key === 'style' && typeof value === 'object') {
            Object.assign(el.style, value);
        } else if (key === 'class') {
            el.className = value;
        } else if (key === 'text') {
            el.textContent = value;
        } else if (value === true) {
            el.setAttribute(key, '');
        } else {
            el.setAttribute(key, String(value));
        }
    }
    for (const child of children.flat()) {
        if (child === null || child === undefined || child === false) continue;
        el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
}

/** @param {string} sel @param {ParentNode} [root] */
export const qs = (sel, root = document) => root.querySelector(sel);
/** @param {string} sel @param {ParentNode} [root] */
export const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Font Awesome 图标 */
export function icon(name, extra = '') {
    return h('i', { class: `fa-solid fa-fw ${name} ${extra}`.trim(), 'aria-hidden': 'true' });
}

/**
 * 元素是否真的显示在页面上（考虑 display:none 的祖先）。
 * @param {Element|null} el
 */
export function isShown(el) {
    if (!(el instanceof HTMLElement)) return false;
    if (el.offsetParent !== null) return true;
    // position:fixed 的元素 offsetParent 为 null，用计算样式兜底
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
}

/**
 * 防抖
 * @template {(...args: any[]) => void} T
 * @param {T} fn
 * @param {number} wait
 * @returns {T}
 */
export function debounce(fn, wait = 100) {
    let t = 0;
    // @ts-ignore
    return (...args) => {
        clearTimeout(t);
        t = window.setTimeout(() => fn(...args), wait);
    };
}

/** 合并到下一帧执行，同一帧内多次调用只执行一次 */
export function rafOnce(fn) {
    let queued = false;
    return () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            fn();
        });
    };
}

/** 转义 HTML */
export function escapeHtml(str) {
    return String(str ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll('\'', '&#39;');
}

/**
 * 阻止 Neo 浮层上的按下事件冒泡到 <html>。
 * 酒馆在 html 上监听 touchstart/mousedown，用来“点外面就关抽屉”；
 * Neo 的浮层不在抽屉里，不拦截的话一点浮层就会把下面的抽屉关掉。
 * @param {HTMLElement} el
 */
export function shieldFromOutsideClose(el) {
    for (const type of ['touchstart', 'mousedown']) {
        el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
}

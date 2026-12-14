/**
 * Neo 自己的底部弹层（模型切换、搜索、更多、设置等）。
 * 只承载 Neo 的“遥控器”界面，不放原版内容。
 */
import { h, icon, shieldFromOutsideClose } from '../core/dom.js';
import { backStack } from '../core/back.js';

/** @type {Set<NeoSheet>} */
const openSheets = new Set();

export class NeoSheet {
    /**
     * @param {object} opts
     * @param {string} opts.title
     * @param {string} [opts.id]
     * @param {'auto'|'full'} [opts.size]
     * @param {() => void} [opts.onClose]
     */
    constructor({ title, id, size = 'auto', onClose }) {
        this.onClose = onClose;
        this.titleEl = h('div.neo-sheet__title', { text: title });
        this.body = h('div.neo-sheet__body');
        this.actions = h('div.neo-sheet__actions');
        const closeBtn = h('button.neo-iconbtn', { type: 'button', 'aria-label': '关闭', onclick: () => this.close() }, icon('fa-xmark'));
        this.panel = h('div.neo-sheet__panel', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
            h('div.neo-sheet__grip'),
            h('div.neo-sheet__head', {}, this.titleEl, this.actions, closeBtn),
            this.body,
        );
        this.root = h(`div.neo-sheet.neo-sheet--${size}`, { id },
            h('div.neo-sheet__scrim', { onclick: () => this.close() }),
            this.panel,
        );
        shieldFromOutsideClose(this.root);
        this.root.addEventListener('keydown', (e) => {
            if (e.key === 'Tab') {
                const controls = this.panel.querySelectorAll('button:enabled, input:enabled');
                const first = controls[0];
                const last = controls[controls.length - 1];
                if (e.target === (e.shiftKey ? first : last)) {
                    e.preventDefault();
                    (e.shiftKey ? last : first).focus();
                }
            }
            if (e.key === 'Escape' && !e.isComposing) {
                e.stopPropagation();
                this.close();
            }
        });
        this._installDragToClose();
    }

    get isOpen() {
        return openSheets.has(this);
    }

    open() {
        if (this.isOpen) return this;
        // 同时只开一个 Neo 弹层
        for (const s of Array.from(openSheets)) s.close();
        this.opener = document.activeElement;
        document.body.append(this.root);
        openSheets.add(this);
        this.panel.querySelector('button')?.focus({ preventScroll: true });
        requestAnimationFrame(() => {
            if (this.isOpen) this.root.classList.add('is-open');
        });
        backStack.push(this, () => this.close());
        return this;
    }

    close() {
        if (!this.isOpen) return;
        openSheets.delete(this);
        if (this.root.contains(document.activeElement)) this.opener?.focus?.({ preventScroll: true });
        this.root.inert = true;
        this.root.removeAttribute('id');
        this.root.classList.remove('is-open');
        backStack.remove(this);
        const done = () => this.root.remove();
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reduce) done();
        else setTimeout(done, 220);
        this.onClose?.();
    }

    /** 向下拖动把手关闭 */
    _installDragToClose() {
        let startY = 0;
        let dy = 0;
        let dragging = false;
        const head = this.panel.querySelector('.neo-sheet__grip');
        const headRow = this.panel.querySelector('.neo-sheet__head');
        const onStart = (e) => {
            if (e.target.closest('button, input, select, textarea')) return;
            dragging = true;
            startY = e.touches[0].clientY;
            dy = 0;
            this.panel.style.transition = 'none';
        };
        const onMove = (e) => {
            if (!dragging) return;
            dy = Math.max(0, e.touches[0].clientY - startY);
            this.panel.style.transform = `translateY(${dy}px)`;
        };
        const onEnd = () => {
            if (!dragging) return;
            dragging = false;
            this.panel.style.transition = '';
            this.panel.style.transform = '';
            if (dy > 90) this.close();
        };
        for (const el of [head, headRow]) {
            el?.addEventListener('touchstart', onStart, { passive: true });
            el?.addEventListener('touchmove', onMove, { passive: true });
            el?.addEventListener('touchend', onEnd);
            el?.addEventListener('touchcancel', onEnd);
        }
    }
}

export function closeAllSheets() {
    const had = openSheets.size > 0;
    for (const s of Array.from(openSheets)) s.close();
    return had;
}

export function hasOpenSheet() {
    return openSheets.size > 0;
}

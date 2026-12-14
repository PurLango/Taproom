/**
 * 输入区增强：快捷操作条 + 回到底部按钮。
 *
 * 快捷操作条上的按钮只是转接到原版 ☰ 菜单里的“继续 / 重新生成 / 代写”，
 * 原版和插件监听这些操作的逻辑完全不变。
 */
import { h, icon, qs, rafOnce, shieldFromOutsideClose } from '../core/dom.js';
import { clickOriginal } from '../core/bridge.js';
import { getContext, onEvent } from '../core/st.js';

const ACTIONS = [
    { label: '继续', icon: 'fa-arrow-right', target: '#option_continue', title: '让 AI 接着上一条往下写' },
    { label: '重新生成', icon: 'fa-rotate-right', target: '#option_regenerate', title: '重新生成最后一条回复' },
    { label: '代写', icon: 'fa-user-pen', target: '#option_impersonate', title: '让 AI 替你写一条消息' },
];

let bar = null;
let generating = false;

export function initActions() {
    buildQuickBar();
    buildScrollDown();
}

function buildQuickBar() {
    const formSheld = qs('#form_sheld');
    if (!formSheld) return;
    bar = h('div#neo-quickbar', { role: 'toolbar', 'aria-label': '快捷操作' });
    for (const a of ACTIONS) {
        bar.append(h('button.neo-chip.neo-chip--action', {
            type: 'button',
            title: a.title,
            onclick: () => {
                if (generating) return;
                clickOriginal(a.target);
            },
        }, icon(a.icon), a.label));
    }
    formSheld.prepend(bar);

    const refresh = rafOnce(() => {
        const ctx = getContext();
        // 欢迎页上只有系统消息，这时“继续 / 重新生成”没有意义
        const hasChat = Array.isArray(ctx.chat) && ctx.chat.some(m => m && !m.is_system);
        bar.classList.toggle('is-hidden', generating || !hasChat);
    });
    // 是否正在生成：以原版“停止”按钮是否显示为准（原版自己也是这样判断的），
    // 比监听事件可靠——后台静默生成（如总结）不会显示停止按钮，也就不会误隐藏操作条。
    const stop = qs('#mes_stop');
    const syncGenerating = () => {
        generating = !!stop && stop.style.display !== 'none' && stop.style.display !== '';
        refresh();
    };
    if (stop) new MutationObserver(syncGenerating).observe(stop, { attributes: true, attributeFilter: ['style'] });
    for (const ev of ['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_DELETED', 'APP_READY']) {
        onEvent(ev, () => refresh());
    }
    syncGenerating();
}

function buildScrollDown() {
    const chat = qs('#chat');
    if (!chat) return;
    const btn = h('button#neo-scrolldown.neo-fab', {
        type: 'button',
        'aria-label': '回到最新消息',
        onclick: () => chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' }),
    }, icon('fa-arrow-down'));
    shieldFromOutsideClose(btn);
    (qs('#form_sheld') || document.body).append(btn);
    // Match the upstream scroll lock. Do not treat typing as a scroll gesture.
    const powerUser = getContext().powerUserSettings;
    let follow = true;
    let lastTop = chat.scrollTop;
    let inputUntil = 0;
    const noteInput = () => { inputUntil = performance.now() + 800; };
    for (const type of ['touchmove', 'pointerdown', 'wheel']) {
        chat.addEventListener(type, noteInput, { passive: true });
    }
    document.addEventListener('keydown', event => {
        if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
        if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) noteInput();
    });

    const update = rafOnce(() => {
        const distance = chat.scrollHeight - chat.scrollTop - chat.clientHeight;
        btn.classList.toggle('is-visible', distance > Math.max(600, chat.clientHeight));
    });
    const stick = rafOnce(() => {
        if (!follow || chat.firstElementChild?.classList.contains('welcomePanel') || document.documentElement.dataset.neoJumping || powerUser?.waifuMode) return;
        const bottom = chat.scrollHeight - chat.clientHeight;
        if (bottom - chat.scrollTop > 1) chat.scrollTop = bottom;
    });
    chat.addEventListener('scroll', () => {
        const top = chat.scrollTop;
        const gap = chat.scrollHeight - top - chat.clientHeight;
        if (gap < 5) follow = true;
        else if (document.documentElement.dataset.neoJumping || performance.now() < inputUntil || (top >= 50 && gap > 160)) follow = false;
        else if (follow && top < lastTop) stick();
        lastTop = top;
        update();
    }, { passive: true });

    const ro = new ResizeObserver(() => {
        if (follow) stick();
        else update();
    });
    ro.observe(chat);
    const watchMes = (/** @type {Element} */ el) => { if (el.classList?.contains('mes')) ro.observe(el); };
    chat.querySelectorAll(':scope > .mes').forEach(watchMes);
    new MutationObserver(list => {
        for (const m of list) {
            m.addedNodes.forEach(n => n instanceof Element && watchMes(n));
            m.removedNodes.forEach(n => n instanceof Element && ro.unobserve(n));
        }
    }).observe(chat, { childList: true });
    onEvent('CHAT_CHANGED', () => {
        follow = true;
        inputUntil = 0;
        update();
    });
    update();
}

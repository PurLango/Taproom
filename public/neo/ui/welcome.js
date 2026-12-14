/**
 * Taproom 开屏欢迎页。
 *
 * 原版没有打开聊天时，会在 #chat 里渲染 .welcomePanel（最近聊天列表）+ 助手消息 + 快捷按钮消息。
 * Taproom 不替换这些节点，只在 .welcomePanel 顶部插入一块品牌区：标志、欢迎语、连接状态、四个快捷入口。
 * 最近聊天列表仍是原版节点（打开、置顶、重命名、删除都走原版事件），只换样式。
 * 进入任一聊天时原版会清空 #chat，品牌区随之消失，不需要额外处理。
 */
import { h, icon, rafOnce } from '../core/dom.js';
import { clickOriginal } from '../core/bridge.js';
import { onEvent } from '../core/st.js';
import { describeConnection } from './model.js';
import { brandMark, openDrawerByKey } from './shell.js';

let statusEls = null;

function greeting() {
    const hour = new Date().getHours();
    if (hour < 5) return '夜深了，Taproom 还亮着灯';
    if (hour < 11) return '早上好，欢迎回到 Taproom';
    if (hour < 18) return '下午好，欢迎回到 Taproom';
    return '晚上好，欢迎回到 Taproom';
}

function buildHero(panel) {
    const dot = h('span.neo-dot');
    const label = h('span.tp-hero__status-text');
    statusEls = { dot, label };
    const status = h('button.tp-hero__status', {
        type: 'button',
        title: '打开 API 连接',
        onclick: () => openDrawerByKey('api'),
    }, dot, label, icon('fa-chevron-right', 'tp-hero__status-caret'));

    const action = (iconName, title, desc, onclick) => h('button.tp-hero__action', { type: 'button', onclick },
        h('span.tp-hero__action-icon', {}, icon(iconName)),
        h('span.tp-hero__action-text', {}, h('span.tp-hero__action-title', { text: title }), h('span.tp-hero__action-desc', { text: desc })),
    );

    const hero = h('section.tp-hero', { 'aria-label': 'Taproom 欢迎页' },
        h('div.tp-hero__brand', {},
            brandMark('tp-hero__mark'),
            h('div.tp-hero__titles', {},
                h('h1.tp-hero__title', { text: greeting() }),
                h('p.tp-hero__sub', { text: '选一位角色，续写上次的故事。' }),
            ),
        ),
        status,
        h('div.tp-hero__actions', {},
            action('fa-address-card', '选择角色', '浏览你的角色卡', () => openDrawerByKey('characters')),
            action('fa-plug', '配置 API', '服务商与模型', () => openDrawerByKey('api')),
            action('fa-file-import', '导入角色卡', 'PNG / JSON', () => clickOriginal('#character_import_button')),
            action('fa-comment-dots', '临时聊天', '不保留记录', () => {
                const btn = panel.querySelector('.openTemporaryChat');
                if (btn instanceof HTMLElement) btn.click();
            }),
        ),
    );
    return hero;
}

function updateStatus() {
    if (!statusEls?.label.isConnected) return;
    const conn = describeConnection();
    statusEls.dot.classList.toggle('is-online', conn.online);
    statusEls.label.textContent = conn.online
        ? `已连接 · ${conn.model || conn.sourceLabel || ''}`.replace(/ · $/, '')
        : `未连接${conn.sourceLabel ? ' · ' + conn.sourceLabel : ''} · 点此配置`;
}

const scan = rafOnce(() => {
    const chat = document.getElementById('chat');
    const panel = chat?.querySelector(':scope > .welcomePanel');
    document.documentElement.classList.toggle('tp-welcome', !!panel);
    if (!panel || panel.querySelector('.tp-hero')) {
        updateStatus();
        return;
    }
    const initial = chat.scrollTop === 0;
    panel.prepend(buildHero(panel));
    // Keep the first visit at the top without overriding an upstream restore.
    if (initial) chat.scrollTop = 0;
    updateStatus();
});

export function initWelcome() {
    const chat = document.getElementById('chat');
    if (!chat) return;
    new MutationObserver(scan).observe(chat, { childList: true });
    for (const ev of ['ONLINE_STATUS_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'MAIN_API_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'CHAT_CHANGED', 'CONNECTION_PROFILE_LOADED', 'SETTINGS_UPDATED']) {
        onEvent(ev, scan);
    }
    scan();
}

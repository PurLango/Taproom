/**
 * Neo 外壳：顶部标题栏、底部导航、抽屉标题栏。
 *
 * 原版顶栏的 9 个图标在手机上挤成一排、没有文字说明，打开的面板也没有标题和关闭按钮。
 * Neo 把它们改成底部导航 + 全屏面板。面板内容仍然是原版抽屉本身（只是换了位置和样式），
 * 开关也走原版抽屉自己的开关函数。
 */
import { h, icon, qs, rafOnce, shieldFromOutsideClose } from '../core/dom.js';
import { DRAWERS, discoverExtraDrawers, getOpenDrawerContents, toggleDrawer, closeAllDrawers } from '../core/registry.js';
import { observeClass, observeChildren, clickOriginal } from '../core/bridge.js';
import { backStack } from '../core/back.js';
import { NeoSheet, closeAllSheets } from './sheet.js';
import { getContext, onEvent } from '../core/st.js';
import { openModelSheet, describeConnection } from './model.js';
import { openSearchSheet } from './search.js';
import { openSettingsSheet } from './settings-sheet.js';

const NAV_ITEMS = [
    { key: 'chat', label: '对话', icon: 'fa-comments' },
    ...DRAWERS.filter(d => d.place === 'nav').map(d => ({ key: d.key, label: d.short, icon: d.icon, drawer: d })),
    { key: 'more', label: '更多', icon: 'fa-grip' },
];

/** @type {Map<string, HTMLElement>} */
const navButtons = new Map();
let moreSheet = null;
let headerEls = null;
let drawerHead = null;

export function initShell() {
    buildHeader();
    buildNav();
    buildDrawerHead();
    watchDrawers();
    watchTyping();
    watchViewport();
    refreshHeader();
    // 开屏欢迎页单独加载：出错时保留原版开屏
    import('./welcome.js').then(m => m.initWelcome()).catch((err) => {
        console.error('[Taproom] 欢迎页初始化失败，已保留原版开屏：', err);
        document.documentElement.classList.add('tp-welcome-failed');
    });
    // 连接工作台单独加载：出错时只保留原版连接面板，不影响其余界面
    import('./api-panel.js').then(m => m.initApiPanel()).catch((err) => {
        console.error('[Taproom] 连接工作台初始化失败，已保留原版连接面板：', err);
        document.documentElement.classList.add('neo-apiwb-failed');
        document.getElementById('neo-apiwb')?.remove();
    });

    const ctxEvents = ['CHAT_CHANGED', 'ONLINE_STATUS_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'MAIN_API_CHANGED',
        'CONNECTION_PROFILE_LOADED', 'SETTINGS_UPDATED', 'CHARACTER_EDITED', 'GROUP_UPDATED', 'APP_READY'];
    for (const ev of ctxEvents) onEvent(ev, () => refreshHeaderSoon());
}

/* ---------------- 顶部标题栏 ---------------- */

function buildHeader() {
    const avatar = h('img.neo-header__avatar', { alt: '', decoding: 'async', loading: 'lazy' });
    const avatarFallback = h('div.neo-header__avatar.neo-header__avatar--empty', {}, brandMark());
    const name = h('div.neo-header__name', { text: 'Taproom' });
    const dot = h('span.neo-dot');
    const model = h('span.neo-header__model', { text: '未连接' });
    const avatarBtn = h('button.neo-header__avatarbtn', {
        type: 'button',
        'aria-label': '角色管理',
        onclick: () => openDrawerByKey('characters'),
    }, avatar, avatarFallback);
    const nameBtn = h('button.neo-header__namebtn', {
        type: 'button',
        'aria-label': '角色管理',
        onclick: () => openDrawerByKey('characters'),
    }, name);
    const chip = h('button.neo-chip.neo-header__chip', {
        type: 'button',
        'aria-label': '切换模型与连接',
        onclick: () => openModelSheet(),
    }, dot, model, icon('fa-chevron-down', 'neo-chip__caret'));
    const who = h('div.neo-header__who', {}, avatarBtn, h('div.neo-header__titles', {}, nameBtn, chip));

    const searchBtn = h('button.neo-iconbtn', { type: 'button', 'aria-label': '搜索聊天', onclick: () => openSearchSheet() }, icon('fa-magnifying-glass'));
    const menuBtn = h('button.neo-iconbtn', { type: 'button', 'aria-label': '聊天菜单', onclick: () => openChatMenu() }, icon('fa-ellipsis-vertical'));

    const header = h('header#neo-header.neo-chrome', { role: 'banner' },
        who,
        h('div.neo-header__actions', {}, searchBtn, menuBtn),
    );
    shieldFromOutsideClose(header);
    document.body.append(header);
    headerEls = { header, avatar, avatarFallback, name, dot, model };
}

const refreshHeaderSoon = rafOnce(() => refreshHeader());

export function refreshHeader() {
    if (!headerEls) return;
    const ctx = getContext();
    let title = '';
    let avatarUrl = '';
    try {
        if (ctx.groupId) {
            const group = ctx.groups?.find(g => String(g.id) === String(ctx.groupId));
            title = group?.name || '群聊';
            const firstMember = group?.members?.[0];
            const member = firstMember && ctx.characters?.find(c => c.avatar === firstMember);
            if (member?.avatar) avatarUrl = ctx.getThumbnailUrl?.('avatar', member.avatar) || '';
        } else if (ctx.characterId !== undefined && ctx.characterId !== null && ctx.characters?.[ctx.characterId]) {
            const ch = ctx.characters[ctx.characterId];
            title = ch.name;
            if (ch.avatar && ch.avatar !== 'none') avatarUrl = ctx.getThumbnailUrl?.('avatar', ch.avatar) || '';
        }
    } catch (e) {
        console.debug('[Taproom] 读取当前角色失败', e);
    }
    headerEls.name.textContent = title || 'Taproom';
    if (avatarUrl) {
        if (headerEls.avatar.getAttribute('src') !== avatarUrl) headerEls.avatar.src = avatarUrl;
        headerEls.avatar.hidden = false;
        headerEls.avatarFallback.hidden = true;
    } else {
        headerEls.avatar.hidden = true;
        headerEls.avatarFallback.hidden = false;
    }
    const conn = describeConnection();
    headerEls.model.textContent = conn.short;
    headerEls.dot.classList.toggle('is-online', conn.online);
    headerEls.header.title = conn.long;
    if (navFoot) {
        navFoot.dot.classList.toggle('is-online', conn.online);
        navFoot.state.textContent = conn.online ? '已连接' : '未连接';
        navFoot.model.textContent = conn.model || conn.sourceLabel || '点此配置模型';
    }
}

/** 打开原版的聊天菜单（☰），Neo 把它显示成底部菜单 */
function openChatMenu() {
    closeAllDrawers();
    // 原版在 document 上监听 click：鼠标不在按钮或菜单上就把菜单收起。
    // 所以要等这次点击冒泡结束后，再给原版按钮发一个不冒泡的 click，只触发按钮自己的“打开”。
    setTimeout(() => {
        const btn = document.getElementById('options_button');
        btn?.dispatchEvent(new MouseEvent('click', { bubbles: false, cancelable: true }));
    }, 0);
}

/* ---------------- 底部导航 ---------------- */

/** Taproom 标志（矢量文件，小尺寸也清晰） */
export function brandMark(cls = '') {
    return h('img', { class: `neo-brandmark ${cls}`.trim(), src: cls === 'tp-hero__mark' ? 'neo/assets/taproom-logo-256.png' : 'neo/assets/taproom-logo-128.png', alt: '', decoding: 'async' });
}

let navFoot = null;

function buildNav() {
    const nav = h('nav#neo-nav.neo-chrome', { 'aria-label': '主导航' });
    // 品牌区和底部状态只在桌面侧边栏显示（手机底栏由 CSS 隐藏）
    nav.append(h('button.neo-nav__brand', {
        type: 'button',
        'aria-label': '返回对话',
        onclick: () => onNavClick('chat'),
    }, brandMark(), h('span.neo-nav__brandname', { text: 'Taproom' })));
    const list = h('div.neo-nav__list');
    for (const item of NAV_ITEMS) {
        const btn = h('button.neo-nav__item', {
            type: 'button',
            dataset: { key: item.key },
            onclick: () => onNavClick(item.key),
        }, icon(item.icon), h('span.neo-nav__label', { text: item.label }));
        navButtons.set(item.key, btn);
        list.append(btn);
    }
    nav.append(list);
    const dot = h('span.neo-dot');
    const state = h('span.neo-nav__foot-state');
    const model = h('span.neo-nav__foot-model');
    navFoot = { dot, state, model };
    nav.append(h('button.neo-nav__foot', {
        type: 'button',
        title: '切换模型与连接',
        onclick: () => openModelSheet(),
    }, dot, h('span.neo-nav__foot-text', {}, state, model), icon('fa-chevron-right', 'neo-nav__foot-caret')));
    shieldFromOutsideClose(nav);
    document.body.append(nav);
}

function onNavClick(key) {
    if (key === 'chat') {
        closeAllSheets();
        closeAllDrawers();
        return;
    }
    if (key === 'more') {
        if (moreSheet?.isOpen) {
            moreSheet.close();
        } else {
            closeAllDrawers();
            openMoreSheet();
        }
        return;
    }
    closeAllSheets();
    const entry = DRAWERS.find(d => d.key === key);
    if (!entry) return;
    toggleDrawer(entry.drawer);
}

export function openDrawerByKey(key) {
    const entry = DRAWERS.find(d => d.key === key);
    if (!entry) return;
    closeAllSheets();
    toggleDrawer(entry.drawer, true);
}

const updateActive = rafOnce(() => {
    const open = getOpenDrawerContents();
    const openIds = new Set(open.map(el => el.id));
    let activeKey = 'chat';
    for (const d of DRAWERS) {
        if (openIds.has(d.content)) activeKey = d.place === 'nav' ? d.key : 'more';
    }
    if (open.length && activeKey === 'chat') activeKey = 'more'; // 插件抽屉
    if (moreSheet?.isOpen) activeKey = 'more';
    for (const [key, btn] of navButtons) {
        btn.classList.toggle('is-active', key === activeKey);
        btn.setAttribute('aria-current', key === activeKey ? 'page' : 'false');
    }
    document.documentElement.classList.toggle('neo-drawer-open', open.length > 0);
    updateDrawerHead(open[open.length - 1]);
});

/* ---------------- “更多”面板 ---------------- */

function openMoreSheet() {
    moreSheet = new NeoSheet({ title: '更多', id: 'neo-more', onClose: () => updateActive() });
    const grid = h('div.neo-grid');
    const tile = (label, iconName, onclick, hint) => h('button.neo-tile', { type: 'button', onclick, title: hint || label },
        h('span.neo-tile__icon', {}, icon(iconName)),
        h('span.neo-tile__label', { text: label }),
    );
    for (const d of DRAWERS.filter(x => x.place === 'more')) {
        grid.append(tile(d.label, d.icon, () => {
            moreSheet.close();
            toggleDrawer(d.drawer, true);
        }));
    }
    const extras = discoverExtraDrawers();
    if (extras.length) {
        moreSheet.body.append(h('div.neo-section-title', { text: '插件面板' }));
    }
    const extraGrid = h('div.neo-grid');
    for (const x of extras) {
        extraGrid.append(tile(x.label, x.icon, () => {
            moreSheet.close();
            if (x.el.classList.contains('drawer')) toggleDrawer(x.el.id || '', true) || x.toggle?.click();
            else x.toggle?.click();
        }));
    }
    const neoGrid = h('div.neo-grid');
    neoGrid.append(
        tile('Taproom 界面设置', 'fa-wand-magic-sparkles', () => {
            moreSheet.close();
            openSettingsSheet();
        }),
        tile('聊天记录管理', 'fa-address-book', () => {
            moreSheet.close();
            clickOriginal('#option_select_chat');
        }),
    );
    moreSheet.body.prepend(grid);
    if (extras.length) moreSheet.body.append(extraGrid);
    moreSheet.body.append(h('div.neo-section-title', { text: 'Taproom' }), neoGrid);
    moreSheet.open();
    updateActive();
}

/* ---------------- 抽屉标题栏 ---------------- */

function buildDrawerHead() {
    const title = h('div.neo-drawerhead__title');
    const close = h('button.neo-iconbtn', { type: 'button', 'aria-label': '关闭面板', onclick: () => closeAllDrawers() }, icon('fa-xmark'));
    const back = h('button.neo-iconbtn', { type: 'button', 'aria-label': '返回对话', onclick: () => closeAllDrawers() }, icon('fa-arrow-left'));
    drawerHead = h('div#neo-drawerhead.neo-chrome', {}, back, title, close);
    shieldFromOutsideClose(drawerHead);
    document.body.append(drawerHead);
}

function updateDrawerHead(openContent) {
    if (!drawerHead) return;
    const title = drawerHead.querySelector('.neo-drawerhead__title');
    if (!openContent) {
        drawerHead.classList.remove('is-visible');
        return;
    }
    const entry = DRAWERS.find(d => d.content === openContent.id);
    let label = entry?.label;
    if (!label) {
        const extra = discoverExtraDrawers().find(x => x.el.contains(openContent));
        label = extra?.label || '面板';
    }
    title.textContent = label;
    drawerHead.classList.add('is-visible');
}

/* ---------------- 监听原版抽屉状态 ---------------- */

const watched = new WeakSet();

function watchDrawers() {
    const holder = document.getElementById('top-settings-holder');
    if (!holder) return;
    const scan = () => {
        for (const content of holder.querySelectorAll('.drawer-content')) {
            if (watched.has(content)) continue;
            watched.add(content);
            const sync = () => {
                const isOpen = content.classList.contains('openDrawer');
                if (isOpen) {
                    backStack.push(content, () => {
                        const toggle = content.closest('.drawer')?.querySelector('.drawer-toggle');
                        if (toggle instanceof HTMLElement && content.classList.contains('openDrawer')) toggle.click();
                    });
                } else {
                    backStack.remove(content);
                }
                updateActive();
            };
            observeClass(content, sync);
            sync();
        }
    };
    scan();
    // 插件可能晚些才往顶栏加抽屉
    observeChildren(holder, scan);
}

/* ---------------- 打字时收起底部导航 ---------------- */

function watchTyping() {
    const ta = qs('#send_textarea');
    if (!ta) return;
    const root = document.documentElement;
    const narrow = matchMedia('(max-width: 1023px)');
    const update = () => root.classList.toggle('neo-typing', narrow.matches && document.activeElement === ta);
    ta.addEventListener('focus', update);
    narrow.addEventListener('change', update);
    update();
    ta.addEventListener('blur', () => {
        // 点发送按钮时 blur 先于 click，延迟一点再恢复，避免布局跳动导致点空
        setTimeout(() => {
            if (document.activeElement !== ta) root.classList.remove('neo-typing');
        }, 150);
    });
}

function watchViewport() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const sync = rafOnce(() => {
        if (viewport.scale !== 1) return;
        const style = document.documentElement.style;
        const offset = Math.max(0, viewport.offsetTop);
        style.setProperty('--neo-vh', viewport.height + 'px');
        style.setProperty('--neo-offset', offset + 'px');
        style.setProperty('--neo-inset', Math.max(0, innerHeight - viewport.height - offset) + 'px');
    });
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    sync();
}

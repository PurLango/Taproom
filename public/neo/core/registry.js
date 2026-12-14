/**
 * 转接映射表：原版顶栏抽屉 ↔ Neo 界面入口。
 *
 * 每一项把一个原版抽屉（.drawer）对应到 Neo 的一个入口。Neo 不复制抽屉内容，
 * 打开入口时只是触发原版抽屉自己的开关，内容仍由原版和插件渲染，
 * 因此往抽屉里插 UI 的插件（酒馆助手、MVU、小白X 等）不需要任何适配。
 *
 * 插件自己新增到顶栏的抽屉不在这张表里，Neo 会自动发现并放进“更多”。
 */

/**
 * @typedef {object} DrawerEntry
 * @property {string} key       Neo 内部键
 * @property {string} drawer    原版 .drawer 容器的 id
 * @property {string} content   原版 .drawer-content 的 id
 * @property {string} label     中文名称
 * @property {string} short     底栏短名
 * @property {string} icon      Font Awesome 图标类
 * @property {'nav'|'more'} place 放在底栏还是“更多”
 */

/** @type {DrawerEntry[]} */
export const DRAWERS = [
    { key: 'characters', drawer: 'rightNavHolder', content: 'right-nav-panel', label: '角色管理', short: '角色', icon: 'fa-address-card', place: 'nav' },
    { key: 'presets', drawer: 'ai-config-button', content: 'left-nav-panel', label: 'AI 回复配置（预设）', short: '预设', icon: 'fa-sliders', place: 'nav' },
    { key: 'api', drawer: 'sys-settings-button', content: 'rm_api_block', label: 'API 连接', short: '连接', icon: 'fa-plug', place: 'nav' },
    { key: 'worldinfo', drawer: 'WI-SP-button', content: 'WorldInfo', label: '世界书', short: '世界书', icon: 'fa-book-atlas', place: 'more' },
    { key: 'extensions', drawer: 'extensions-settings-button', content: 'rm_extensions_block', label: '扩展', short: '扩展', icon: 'fa-cubes', place: 'more' },
    { key: 'formatting', drawer: 'advanced-formatting-button', content: 'AdvancedFormatting', label: '高级格式化', short: '格式', icon: 'fa-font', place: 'more' },
    { key: 'persona', drawer: 'persona-management-button', content: 'PersonaManagement', label: '用户角色', short: '用户角色', icon: 'fa-face-smile', place: 'more' },
    { key: 'user', drawer: 'user-settings-button', content: 'user-settings-block', label: '用户设置', short: '用户设置', icon: 'fa-user-gear', place: 'more' },
    { key: 'backgrounds', drawer: 'backgrounds-button', content: 'Backgrounds', label: '背景', short: '背景', icon: 'fa-panorama', place: 'more' },
];

const KNOWN_DRAWER_IDS = new Set(DRAWERS.map(d => d.drawer));

/**
 * 发现插件额外加到顶栏里的抽屉/按钮
 * @returns {{ el: HTMLElement, toggle: HTMLElement|null, label: string, icon: string, id: string }[]}
 */
export function discoverExtraDrawers() {
    const holder = document.getElementById('top-settings-holder');
    if (!holder) return [];
    const out = [];
    for (const child of Array.from(holder.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (child.id && KNOWN_DRAWER_IDS.has(child.id)) continue;
        if (child.classList.contains('neo-ignore')) continue;
        const toggle = child.querySelector('.drawer-toggle') || child;
        const iconEl = child.querySelector('.drawer-icon, i[class*="fa-"], [class*="fa-"]');
        const faClass = iconEl ? Array.from(iconEl.classList).find(c => c.startsWith('fa-') && !['fa-solid', 'fa-regular', 'fa-brands', 'fa-fw'].includes(c)) : '';
        const label = (iconEl?.getAttribute('title') || child.getAttribute('title') || toggle.getAttribute('title') || child.id || '插件面板').trim();
        out.push({ el: child, toggle: /** @type {HTMLElement} */ (toggle), label, icon: faClass || 'fa-puzzle-piece', id: child.id });
    }
    return out;
}

/** @param {string} key */
export function getDrawer(key) {
    return DRAWERS.find(d => d.key === key);
}

/** 当前打开的原版抽屉内容元素（含经典模式留下的固定面板） */
export function getOpenDrawerContents() {
    return Array.from(document.querySelectorAll('#top-settings-holder .drawer-content.openDrawer'));
}

/**
 * 打开/关闭某个原版抽屉：调用原版的开关，原版会自动关闭其它抽屉。
 * @param {string} drawerId .drawer 容器 id
 * @param {boolean} [force] true=只打开 false=只关闭
 */
export function toggleDrawer(drawerId, force) {
    const drawer = document.getElementById(drawerId);
    const toggle = drawer?.querySelector(':scope > .drawer-toggle') || drawer?.querySelector('.drawer-toggle');
    const content = drawer?.querySelector('.drawer-content');
    if (!(toggle instanceof HTMLElement) || !content) return false;
    const isOpen = content.classList.contains('openDrawer');
    if (force === true && isOpen) return true;
    if (force === false && !isOpen) return true;
    // Close other overlays synchronously via their original toggles before opening.
    if (!isOpen) closeAllDrawers();
    toggle.click();
    return true;
}

/** 关闭所有打开的原版抽屉（与原版“点空白处关闭”的行为一致） */
export function closeAllDrawers() {
    const open = getOpenDrawerContents();
    for (const content of open) {
        const drawer = content.closest('.drawer');
        const toggle = drawer?.querySelector('.drawer-toggle');
        if (toggle instanceof HTMLElement) {
            toggle.click();
        } else {
            content.classList.remove('openDrawer');
            content.classList.add('closedDrawer');
        }
    }
    return open.length > 0;
}

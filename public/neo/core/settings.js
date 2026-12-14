/**
 * Neo 自己的界面设置。只存在浏览器 localStorage 里，和酒馆的 settings.json 互不干扰，
 * 所以删掉 Neo 或切回经典界面不会影响任何酒馆数据。
 */

const KEY = 'neo:settings';
const boot = /** @type {any} */ (window).__NEO_BOOT__ || { settings: {}, defaults: {}, mode: 'classic' };

/** 设置项 → <html> 上的类名，开关时即时生效，无需刷新 */
const CLASS_MAP = {
    perf: 'neo-perf',
    lazyMessages: 'neo-lazy',
    declutter: 'neo-declutter',
    quickActions: 'neo-quick',
    hideNavOnType: 'neo-hide-nav-on-type',
};

const listeners = new Set();

export const neoSettings = {
    /** @returns {Record<string, any>} */
    all() {
        return { ...boot.defaults, ...boot.settings };
    },
    get(key) {
        return this.all()[key];
    },
    set(key, value) {
        boot.settings[key] = value;
        try {
            localStorage.setItem(KEY, JSON.stringify(boot.settings));
        } catch (e) {
            console.warn('[Neo] 无法保存设置', e);
        }
        if (key in CLASS_MAP) {
            document.documentElement.classList.toggle(CLASS_MAP[key], !!value);
        }
        if (key === 'theme') {
            document.documentElement.classList.toggle('neo-theme', value === 'neo');
        }
        for (const fn of listeners) fn(key, value);
    },
    onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    },
    /** 当前实际生效的模式（考虑地址栏 ?classic / ?neo） */
    get mode() {
        return boot.mode;
    },
};

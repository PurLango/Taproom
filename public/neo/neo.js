/**
 * Taproom 入口。
 *
 * 在原版 script.js 之后以 ES 模块加载。等原版初始化完成（APP_READY）再搭外壳，
 * 这样所有插件的界面都已挂到原版元素上，Taproom 只是在外面换布局、加遥控器。
 *
 * 任一模块出错都只影响 Taproom 自己：会回退为经典布局并在控制台打印原因，不会挡住原版。
 */
import { onEvent } from './core/st.js';
import { neoSettings } from './core/settings.js';
import { watchDialogs } from './core/back.js';
import { h, icon } from './core/dom.js';

const root = document.documentElement;

async function boot() {
    if (neoSettings.mode !== 'neo') {
        addEnableNeoMenuItem();
        return;
    }
    try {
        const [{ initShell }, { initActions }] = await Promise.all([
            import('./ui/shell.js'),
            import('./ui/actions.js'),
        ]);
        if (!getComputedStyle(root).getPropertyValue('--neo-header-h')) {
            throw new Error('Taproom stylesheet unavailable');
        }
        initShell();
        initActions();
        watchDialogs();
        root.classList.add('neo-ready');
        console.info('[Taproom] 界面已加载');
    } catch (err) {
        console.error('[Taproom] 初始化失败，已回退到经典布局：', err);
        // A partially mounted shell can retain observers and history handlers.
        // Re-enter the normal classic boot path without persisting the override.
        if (document.getElementById('neo-header')) {
            const target = new URL(location.href);
            target.searchParams.set('classic', '1');
            location.replace(target.href);
            return;
        }
        root.classList.remove('neo', 'neo-theme', 'neo-ready', 'neo-quick', 'neo-lazy', 'neo-perf', 'neo-declutter', 'neo-hide-nav-on-type');
        root.classList.add('neo-classic', 'neo-failed');
        addEnableNeoMenuItem();
        /** @type {any} */ (window).toastr?.error('Taproom 界面加载失败，已临时使用经典界面。详情见浏览器控制台。', 'Taproom');
    }
}

/** 经典模式下在 ☰ 菜单底部放一个“切换到 Taproom 界面”的入口 */
function addEnableNeoMenuItem() {
    const menu = document.querySelector('#options .options-content');
    if (!menu || document.getElementById('neo_option_enable')) return;
    const item = h('a#neo_option_enable', {
        onclick: () => {
            neoSettings.set('mode', 'neo');
            location.replace(location.pathname);
        },
    }, icon('fa-wand-magic-sparkles', 'fa-lg'), h('span', { text: '切换到 Taproom 界面' }));
    menu.append(h('hr'), item);
}

onEvent('APP_READY', () => {
    boot();
});

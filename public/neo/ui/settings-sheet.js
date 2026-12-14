/**
 * Neo 界面设置。这里的开关只影响 Neo 外观和行为，不改酒馆数据。
 */
import { h, icon } from '../core/dom.js';
import { neoSettings } from '../core/settings.js';
import { NeoSheet } from './sheet.js';

const TOGGLES = [
    { key: 'perf', label: '性能模式', desc: '关闭毛玻璃和重阴影。手机上最明显的卡顿来源，建议开启。' },
    { key: 'lazyMessages', label: '长对话加速', desc: '屏幕外的消息延后绘制，滚动长对话更顺。含插件界面（iframe）的消息不受影响。' },
    { key: 'quickActions', label: '快捷操作条', desc: '输入框上方显示“继续 / 重新生成 / 代写”。' },
    { key: 'hideNavOnType', label: '打字时收起底部导航', desc: '弹出键盘后把空间留给输入框和消息。' },
    { key: 'declutter', label: '精简界面', desc: '隐藏已弃用的入口（如 Extras API、拖拽把手）。只是隐藏，功能和插件依赖都还在。' },
];

export function openSettingsSheet() {
    const sheet = new NeoSheet({ title: 'Taproom 界面设置', id: 'neo-settings-sheet', size: 'full' });
    const s = neoSettings.all();

    const list = h('div.neo-list.neo-list--settings');
    for (const t of TOGGLES) {
        const input = h('input', { type: 'checkbox', role: 'switch' });
        /** @type {HTMLInputElement} */ (input).checked = !!s[t.key];
        input.addEventListener('change', () => neoSettings.set(t.key, /** @type {HTMLInputElement} */ (input).checked));
        list.append(h('label.neo-setting', {},
            h('span.neo-setting__text', {}, h('span.neo-setting__label', { text: t.label }), h('span.neo-setting__desc', { text: t.desc })),
            h('span.neo-switch', {}, input, h('span.neo-switch__track')),
        ));
    }

    const themeSel = h('div.neo-segment', {},
        ...[['neo', 'Taproom 配色'], ['st', '跟随酒馆主题']].map(([v, label]) => h('button', {
            type: 'button',
            class: `neo-segment__btn ${s.theme === v ? 'is-selected' : ''}`,
            onclick: (e) => {
                neoSettings.set('theme', v);
                themeSel.querySelectorAll('.neo-segment__btn').forEach(b => b.classList.toggle('is-selected', b === e.currentTarget));
            },
        }, label)),
    );

    sheet.body.append(
        h('div.neo-section-title', { text: '配色' }),
        themeSel,
        h('p.neo-muted', { text: '“跟随酒馆主题”会使用你在 用户设置 → 界面主题 里配的颜色，Taproom 只调整布局。' }),
        h('div.neo-section-title', { text: '体验' }),
        list,
        h('div.neo-section-title', { text: '界面模式' }),
        h('div.neo-card', {},
            h('p', { text: '可以随时切回原版经典界面对照。两种界面用的是同一份数据和同一套插件。' }),
            h('div.neo-row', {},
                h('button.neo-btn.neo-btn--ghost', {
                    type: 'button',
                    onclick: () => {
                        neoSettings.set('mode', 'classic');
                        location.replace(location.pathname);
                    },
                }, icon('fa-clock-rotate-left'), '切回经典界面'),
            ),
            h('p.neo-muted', { text: '经典界面里可以从 ☰ 菜单最下方的“切换到 Taproom 界面”切回来；也可以在地址后加 ?taproom 临时打开。' }),
        ),
        h('p.neo-muted.neo-about', { text: `Taproom · 基于 SillyTavern ${getStVersion()}` }),
    );
    sheet.open();
}

function getStVersion() {
    const el = document.getElementById('version_display');
    const txt = el?.textContent?.trim();
    if (txt) return txt.replace(/^SillyTavern\s*/i, '');
    return '1.19.1';
}

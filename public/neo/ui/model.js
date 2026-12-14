/**
 * 模型与连接快速切换。
 *
 * 原版切换模型要：打开 API 抽屉 → 往下翻找到当前接口的模型下拉框 → 在长列表里找。
 * Neo 把“当前连接状态 / 连接配置 / 最近用过的模型 / 全部模型（可搜索）”放进一个弹层。
 *
 * 转接方式：模型列表读自原版下拉框，选中后写回原版下拉框并触发 change，
 * 所以保存设置、刷新 token 计数、插件监听等全部走原版逻辑。
 */
import { h, icon, escapeHtml } from '../core/dom.js';
import { readSelectOptions, setOriginalValue, selectNative, clickOriginal } from '../core/bridge.js';
import { getContext } from '../core/st.js';
import { NeoSheet } from './sheet.js';
import { toggleDrawer } from '../core/registry.js';

const RECENT_KEY = 'neo:recentModels';
const RECENT_MAX = 6;

/** 聊天补全来源 → 模型下拉框 id 的特殊映射（其余按 model_<来源>_select 规则） */
const CC_SELECT_OVERRIDES = {
    makersuite: 'model_google_select',
    custom: 'model_custom_select',
    azure_openai: 'azure_openai_model',
};

/** main_api → 原版“连接”按钮 */
const CONNECT_BUTTONS = {
    openai: '#api_button_openai',
    textgenerationwebui: '#api_button_textgenerationwebui',
    novel: '#api_button_novel',
    kobold: '#api_button',
};

function optionText(selectId, value) {
    const sel = document.getElementById(selectId);
    if (!(sel instanceof HTMLSelectElement)) return value || '';
    const opt = Array.from(sel.options).find(o => o.value === value);
    return (opt?.textContent || value || '').trim();
}

/**
 * 当前连接的描述
 * @returns {{ online: boolean, api: string, source: string, sourceLabel: string, model: string, short: string, long: string, key: string }}
 */
export function describeConnection() {
    const ctx = getContext();
    const api = ctx.mainApi || '';
    const status = ctx.onlineStatus;
    const online = !!status && status !== 'no_connection';
    let source = '';
    let sourceLabel = optionText('main_api', api);
    let model = '';
    try {
        if (api === 'openai') {
            source = ctx.chatCompletionSettings?.chat_completion_source || '';
            sourceLabel = optionText('chat_completion_source', source) || source;
            model = ctx.getChatCompletionModel?.() || '';
        } else if (api === 'textgenerationwebui') {
            source = ctx.textCompletionSettings?.type || '';
            sourceLabel = optionText('textgen_type', source) || source;
            model = online ? String(status) : '';
        } else if (api === 'novel') {
            model = ctx.novelAiSettings?.model_novel || (online ? String(status) : '');
        } else {
            model = online ? String(status) : '';
        }
    } catch (e) {
        console.debug('[Neo] 读取连接信息失败', e);
    }
    const shortModel = model ? model.split('/').pop() : '';
    const short = online ? (shortModel || sourceLabel || '已连接') : `未连接${sourceLabel ? ' · ' + sourceLabel : ''}`;
    const long = [sourceLabel, model, online ? '已连接' : '未连接'].filter(Boolean).join(' · ');
    return { online, api, source, sourceLabel, model, short, long, key: `${api}:${source}` };
}

/** 找到当前接口对应的原版模型下拉框 */
function getModelSelect(conn = describeConnection()) {
    const ids = [];
    if (conn.api === 'openai') {
        if (CC_SELECT_OVERRIDES[conn.source]) ids.push(CC_SELECT_OVERRIDES[conn.source]);
        ids.push(`model_${conn.source}_select`);
    } else if (conn.api === 'textgenerationwebui') {
        ids.push(`${conn.source}_model`);
    } else if (conn.api === 'novel') {
        ids.push('model_novel_select');
    }
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el instanceof HTMLSelectElement) return el;
    }
    return null;
}

function loadRecent() {
    try {
        const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '{}');
        if (!recent || typeof recent !== 'object' || Array.isArray(recent)) return {};
        return Object.fromEntries(Object.entries(recent).filter(([, list]) => Array.isArray(list)));
    } catch {
        return {};
    }
}

function pushRecent(key, model) {
    if (!model) return;
    const all = loadRecent();
    const list = (all[key] || []).filter(m => m !== model);
    list.unshift(model);
    all[key] = list.slice(0, RECENT_MAX);
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(all));
    } catch { /* 忽略 */ }
}

let sheet = null;

export function openModelSheet() {
    const conn = describeConnection();
    sheet = new NeoSheet({ title: '模型与连接', id: 'neo-model-sheet', size: 'full' });

    // 状态卡片
    const statusCard = h('div.neo-card.neo-conn',
        {},
        h('div.neo-conn__row', {},
            h('span', { class: `neo-dot ${conn.online ? 'is-online' : ''}` }),
            h('div.neo-conn__text', {},
                h('div.neo-conn__title', { text: conn.online ? '已连接' : '未连接' }),
                h('div.neo-conn__sub', { text: [conn.sourceLabel, conn.model].filter(Boolean).join(' · ') || '尚未选择接口' }),
            ),
        ),
        h('div.neo-conn__actions', {},
            CONNECT_BUTTONS[conn.api] && h('button.neo-btn', {
                type: 'button',
                onclick: () => {
                    clickOriginal(CONNECT_BUTTONS[conn.api]);
                    toast('正在连接…');
                },
            }, icon('fa-plug'), conn.online ? '重新连接' : '连接'),
            conn.api === 'openai' && document.getElementById('test_api_button') && h('button.neo-btn.neo-btn--ghost', {
                type: 'button',
                title: '会发送一条很短的测试消息，可能产生少量费用',
                onclick: () => clickOriginal('#test_api_button'),
            }, icon('fa-vial'), '测试'),
            h('button.neo-btn.neo-btn--ghost', {
                type: 'button',
                onclick: () => {
                    sheet.close();
                    toggleDrawer('sys-settings-button', true);
                },
            }, icon('fa-gear'), '连接设置'),
        ),
    );
    sheet.body.append(statusCard);

    // 连接配置（原版“连接配置”扩展）
    const profiles = document.getElementById('connection_profiles');
    if (profiles instanceof HTMLSelectElement) {
        const opts = readSelectOptions(profiles).filter(o => o.value);
        if (opts.length) {
            sheet.body.append(h('div.neo-section-title', { text: '连接配置' }));
            const row = h('div.neo-chips');
            for (const o of opts) {
                row.append(h('button', {
                    type: 'button',
                    class: `neo-chip ${o.selected ? 'is-selected' : ''}`,
                    onclick: () => {
                        selectNative(profiles, o.value);
                        toast(`已切换到配置：${o.label}`);
                        sheet.close();
                    },
                }, o.label));
            }
            sheet.body.append(row);
        }
    }

    const select = getModelSelect(conn);
    const recent = (loadRecent()[conn.key] || []);

    if (conn.api === 'openai' && conn.source === 'custom') {
        sheet.body.append(buildCustomModelInput(conn));
    }

    if (!select) {
        sheet.body.append(h('p.neo-muted', { text: '当前接口的模型需要在完整设置里选择。' }));
        sheet.open();
        return;
    }

    const options = readSelectOptions(select).filter(o => !o.disabled && o.value !== '');
    if (!options.length) {
        sheet.body.append(h('p.neo-muted', { text: conn.online ? '这个接口没有返回模型列表。' : '连接后才能拿到模型列表。' }));
        sheet.open();
        return;
    }

    const recentOpts = recent.map(v => options.find(o => o.value === v)).filter(Boolean);
    if (recentOpts.length) {
        sheet.body.append(h('div.neo-section-title', { text: '最近使用' }));
        const list = h('div.neo-list');
        for (const o of recentOpts) list.append(modelRow(o, select, conn));
        sheet.body.append(list);
    }

    const search = h('input.neo-input', { type: 'search', placeholder: `搜索 ${options.length} 个模型`, autocomplete: 'off', enterkeyhint: 'search' });
    const listAll = h('div.neo-list');
    const render = () => {
        const q = search.value.trim().toLowerCase();
        listAll.textContent = '';
        let lastGroup = null;
        let shown = 0;
        for (const o of options) {
            if (q && !o.label.toLowerCase().includes(q) && !o.value.toLowerCase().includes(q)) continue;
            if (o.group && o.group !== lastGroup) {
                listAll.append(h('div.neo-list__group', { text: o.group }));
                lastGroup = o.group;
            }
            listAll.append(modelRow(o, select, conn));
            if (++shown >= 400) break; // 超长列表（如 OpenRouter）只渲染前 400 条，避免卡顿
        }
        if (!shown) listAll.append(h('p.neo-muted', { text: '没有匹配的模型' }));
    };
    search.addEventListener('input', render);
    sheet.body.append(h('div.neo-section-title', { text: '全部模型' }), search, listAll);
    render();
    sheet.open();
    // 选中项滚到可见
    requestAnimationFrame(() => listAll.querySelector('.is-selected')?.scrollIntoView({ block: 'center' }));
}

function modelRow(o, select, conn) {
    const isSel = select.value === o.value;
    return h('button', {
        type: 'button',
        class: `neo-list__item ${isSel ? 'is-selected' : ''}`,
        onclick: () => {
            setOriginalValue(select, o.value);
            pushRecent(conn.key, o.value);
            toast(`已切换模型：${o.label}`);
            sheet?.close();
        },
    },
    h('span.neo-list__label', { text: o.label }),
    o.label !== o.value ? h('span.neo-list__meta', { text: o.value }) : null,
    isSel ? icon('fa-check', 'neo-list__check') : null,
    );
}

/** 自定义（OpenAI 兼容）接口：可直接输入模型 ID */
function buildCustomModelInput(conn) {
    const input = document.getElementById('custom_model_id');
    const wrap = h('div.neo-card');
    if (!(input instanceof HTMLInputElement)) return wrap;
    const field = h('input.neo-input', { type: 'text', value: input.value, placeholder: '输入任意模型 ID', autocomplete: 'off' });
    const apply = h('button.neo-btn', {
        type: 'button',
        onclick: () => {
            const v = field.value.trim();
            if (!v) return;
            setOriginalValue(input, v, 'input');
            pushRecent(conn.key, v);
            toast(`已切换模型：${v}`);
            sheet?.close();
        },
    }, '使用');
    wrap.append(h('div.neo-section-title', { text: '模型 ID' }), h('div.neo-row', {}, field, apply));
    return wrap;
}

function toast(msg) {
    const t = /** @type {any} */ (window).toastr;
    if (t) t.info(escapeHtml(msg), '', { timeOut: 1600, preventDuplicates: true });
}

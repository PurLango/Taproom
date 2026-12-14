/**
 * Taproom「API 连接」工作台。
 *
 * 打开原版 API 抽屉（#rm_api_block）时，在抽屉最上方插入一块 Taproom 自己的面板：
 * 服务商切换 → 接口地址 / 密钥 → 模型（手填 / 拉取 / 搜索 / 收藏）→ 连接配置方案。
 * 原版面板整体收进底部的「高级设置」，默认隐藏，展开后与经典界面完全一致。
 *
 * 转接原则（与 bridge.js 相同）：
 * - 所有设置都写回原版控件并按原版方式派发事件，保存、连接、插件监听全部走原版逻辑；
 * - API 密钥只在点击「保存并连接」时写进原版密钥输入框，再点原版「连接」按钮，
 *   由原版 writeSecret 存进服务端密钥库并清空输入框。Taproom 不在任何浏览器存储里保存密钥；
 * - 手填的模型 ID 通过在原版下拉框里补一个 <option> 再选中来生效，
 *   因此最终发往后端的 model 字段就是原版 getChatCompletionModel() 的返回值。
 */
import { h, icon, escapeHtml, debounce } from '../core/dom.js';
import { setOriginalValue, selectNative, clickOriginal, readSelectOptions } from '../core/bridge.js';
import { getContext, onEvent } from '../core/st.js';
import { SECRET_KEYS, secret_state } from '../../scripts/secrets.js';

const $ = /** @type {any} */ (window).jQuery;

/* ------------------------------------------------------------------ */
/* 服务商定义                                                          */
/* ------------------------------------------------------------------ */

/**
 * @typedef {object} Provider
 * @property {string} id
 * @property {string} label
 * @property {string} hint
 * @property {string} icon
 * @property {string} source        原版 chat_completion_source 取值
 * @property {string} keyInput      原版密钥输入框
 * @property {string} secretKey     原版 SECRET_KEYS 中的键
 * @property {string} [urlInput]    写入哪个原版地址框
 * @property {'custom'|'proxy'|'none'} urlKind
 * @property {string} [urlPlaceholder]
 * @property {string} [defaultUrl]
 * @property {boolean} [keyless]
 * @property {boolean} [noList]     原版不支持从该接口拉取模型列表
 */

/** @type {Provider[]} */
const PROVIDERS = [
    { id: 'custom', label: 'OpenAI 兼容中转', hint: '中转站 / 自建网关', icon: 'fa-shuffle', source: 'custom', keyInput: '#api_key_custom', secretKey: SECRET_KEYS.CUSTOM, urlInput: '#custom_api_url_text', urlKind: 'custom', urlPlaceholder: 'https://你的中转地址/v1', keyless: true },
    { id: 'openai', label: 'OpenAI', hint: '官方 API', icon: 'fa-bolt', source: 'openai', keyInput: '#api_key_openai', secretKey: SECRET_KEYS.OPENAI, urlInput: '#openai_reverse_proxy', urlKind: 'proxy', urlPlaceholder: '留空使用官方地址 https://api.openai.com/v1' },
    { id: 'claude', label: 'Claude', hint: 'Anthropic', icon: 'fa-feather-pointed', source: 'claude', keyInput: '#api_key_claude', secretKey: SECRET_KEYS.CLAUDE, urlInput: '#openai_reverse_proxy', urlKind: 'proxy', urlPlaceholder: '留空使用官方地址 https://api.anthropic.com/v1', noList: true },
    { id: 'gemini', label: 'Gemini', hint: 'Google AI Studio', icon: 'fa-star-of-life', source: 'makersuite', keyInput: '#api_key_makersuite', secretKey: SECRET_KEYS.MAKERSUITE, urlInput: '#openai_reverse_proxy', urlKind: 'proxy', urlPlaceholder: '留空使用官方地址' },
    { id: 'deepseek', label: 'DeepSeek', hint: '官方 API', icon: 'fa-water', source: 'deepseek', keyInput: '#api_key_deepseek', secretKey: SECRET_KEYS.DEEPSEEK, urlInput: '#openai_reverse_proxy', urlKind: 'proxy', urlPlaceholder: '留空使用官方地址' },
    { id: 'openrouter', label: 'OpenRouter', hint: '聚合多家模型', icon: 'fa-route', source: 'openrouter', keyInput: '#api_key_openrouter', secretKey: SECRET_KEYS.OPENROUTER, urlKind: 'none' },
    { id: 'local', label: '本地模型', hint: 'Ollama / LM Studio 等', icon: 'fa-house-laptop', source: 'custom', keyInput: '#api_key_custom', secretKey: SECRET_KEYS.CUSTOM, urlInput: '#custom_api_url_text', urlKind: 'custom', urlPlaceholder: 'http://127.0.0.1:11434/v1', defaultUrl: 'http://127.0.0.1:11434/v1', keyless: true },
];

/** 聊天补全来源 → 模型下拉框 id 的特殊映射（其余按 model_<来源>_select） */
const SELECT_OVERRIDES = {
    makersuite: 'model_google_select',
    custom: 'model_custom_select',
    azure_openai: 'azure_openai_model',
};

/** 经典接口 → 原版连接按钮 */
const CLASSIC_CONNECT = {
    kobold: '#api_button',
    textgenerationwebui: '#api_button_textgenerationwebui',
    novel: '#api_button_novel',
};

const LOCAL_URL_RE = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i;
const DEPRECATED_RE = /deprecated|已弃用/i;
const CUSTOM_GROUP_LABEL = 'Taproom 自定义';
const LIST_LIMIT = 300;

/* ------------------------------------------------------------------ */
/* 本地偏好（只存模型 ID 和收藏，不含任何密钥）                         */
/* ------------------------------------------------------------------ */

const STORE = {
    customModels: 'neo:customModels', // { [selectId]: string[] } 手填过的模型 ID，启动时由 neo-boot 预先补进下拉框
    manualPin: 'neo:manualModel',     // { [source]: string } 手填且不在接口列表里的当前模型，重新连接后补回
    favorites: 'neo:favModels',       // { [source]: string[] }
    recent: 'neo:recentModels',       // 与模型弹层共用：{ ['openai:<source>']: string[] }
};

function readJson(key) {
    try {
        const v = JSON.parse(localStorage.getItem(key) || '{}');
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

function writeJson(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch { /* 存储不可用时只是不记住 */ }
}

function listFrom(map, key) {
    const v = map[key];
    return Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : [];
}

function pushRecent(source, model) {
    const all = readJson(STORE.recent);
    const key = `openai:${source}`;
    all[key] = [model, ...listFrom(all, key).filter(m => m !== model)].slice(0, 6);
    writeJson(STORE.recent, all);
}

function toggleFavorite(source, model) {
    const all = readJson(STORE.favorites);
    const list = listFrom(all, source);
    all[source] = list.includes(model) ? list.filter(m => m !== model) : [model, ...list].slice(0, 30);
    writeJson(STORE.favorites, all);
    return all[source].includes(model);
}

function rememberCustomModel(selectId, model) {
    const all = readJson(STORE.customModels);
    all[selectId] = [model, ...listFrom(all, selectId).filter(m => m !== model)].slice(0, 20);
    writeJson(STORE.customModels, all);
}

function setPin(source, model) {
    const all = readJson(STORE.manualPin);
    if (model) all[source] = model;
    else delete all[source];
    writeJson(STORE.manualPin, all);
}

/* ------------------------------------------------------------------ */
/* 读取原版状态                                                        */
/* ------------------------------------------------------------------ */

function mainApi() {
    return /** @type {HTMLSelectElement|null} */ (document.getElementById('main_api'))?.value || getContext().mainApi || '';
}

function currentSource() {
    return getContext().chatCompletionSettings?.chat_completion_source
        || /** @type {HTMLSelectElement|null} */ (document.getElementById('chat_completion_source'))?.value || '';
}

function currentModel() {
    try {
        return getContext().getChatCompletionModel?.() || '';
    } catch {
        return '';
    }
}

function originalValue(selector) {
    const el = selector ? document.querySelector(selector) : null;
    return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : '';
}

function customUrl() {
    return originalValue('#custom_api_url_text').trim();
}

/** @returns {HTMLSelectElement|null} */
export function getModelSelectFor(source) {
    const ids = [SELECT_OVERRIDES[source], `model_${source}_select`].filter(Boolean);
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el instanceof HTMLSelectElement) return el;
    }
    return null;
}

function isOnline() {
    const s = getContext().onlineStatus;
    return !!s && s !== 'no_connection';
}

function hasSecret(provider) {
    const v = secret_state?.[provider.secretKey];
    return Array.isArray(v) ? v.length > 0 : !!v;
}

function activeSecretLabel(provider) {
    const v = secret_state?.[provider.secretKey];
    if (!Array.isArray(v)) return '';
    const active = v.find(x => x?.active);
    return active?.label || '';
}

function sourceLabel(source) {
    const sel = document.getElementById('chat_completion_source');
    if (!(sel instanceof HTMLSelectElement)) return source;
    return Array.from(sel.options).find(o => o.value === source)?.textContent?.trim() || source;
}

/** 当前所在的 Taproom 服务商；不在常用列表里时返回该来源的通用描述 */
function resolveProvider() {
    const source = currentSource();
    if (source === 'custom') {
        if (state.forcedTile === 'local' || state.forcedTile === 'custom') return PROVIDERS.find(p => p.id === state.forcedTile);
        return PROVIDERS.find(p => p.id === (LOCAL_URL_RE.test(customUrl()) ? 'local' : 'custom'));
    }
    const known = PROVIDERS.find(p => p.source === source);
    if (known) return known;
    /** @type {Provider} */
    const generic = {
        id: `other:${source}`,
        label: sourceLabel(source),
        hint: '其他聊天来源',
        icon: 'fa-plug',
        source,
        keyInput: `#api_key_${source}`,
        secretKey: `api_key_${source}`,
        urlKind: 'none',
    };
    return generic;
}

/* ------------------------------------------------------------------ */
/* 写回原版                                                            */
/* ------------------------------------------------------------------ */

/** 切到「聊天补全」+ 指定来源，走原版 change 事件 */
function switchSource(source) {
    if (mainApi() !== 'openai') setOriginalValue('#main_api', 'openai', 'change');
    if (currentSource() !== source) setOriginalValue('#chat_completion_source', source, 'change');
}

/** 在原版下拉框里补一个选项（放进 Taproom 自定义分组），已存在则不动 */
function ensureOption(select, model) {
    if (Array.from(select.options).some(o => o.value === model)) return;
    let group = Array.from(select.querySelectorAll('optgroup')).find(g => g.dataset.taproom === 'custom');
    if (!group) {
        group = document.createElement('optgroup');
        group.label = CUSTOM_GROUP_LABEL;
        group.dataset.taproom = 'custom';
        select.append(group);
    }
    const opt = document.createElement('option');
    opt.value = model;
    opt.textContent = model;
    group.append(opt);
}

/** 当前来源从接口拉到 / 内置的模型 ID（不含 Taproom 补进去的） */
function listedModels(select) {
    if (!select) return [];
    return readSelectOptions(select)
        .filter(o => o.value && !(o.group === CUSTOM_GROUP_LABEL))
        .map(o => o.value);
}

let applying = false;

/**
 * 把模型 ID 写进原版设置。返回原版实际生效的模型 ID。
 * @param {string} model
 * @param {{ quiet?: boolean }} [opts]
 */
export function applyModel(model, { quiet = false } = {}) {
    model = String(model || '').trim();
    if (!model) return '';
    const source = currentSource();
    applying = true;
    try {
        if (source === 'custom') {
            setOriginalValue('#custom_model_id', model, 'input');
            const sel = getModelSelectFor('custom');
            if (sel && Array.from(sel.options).some(o => o.value === model)) sel.value = model;
        } else {
            const sel = getModelSelectFor(source);
            if (!sel) {
                if (!quiet) toast('当前来源没有可写的模型选项，请在下方「高级设置」里选择。', 'warning');
                return currentModel();
            }
            const listed = listedModels(sel).includes(model);
            if (!listed) {
                ensureOption(sel, model);
                rememberCustomModel(sel.id, model);
            }
            setPin(source, listed ? '' : model);
            setOriginalValue(sel, model, 'change');
        }
    } finally {
        applying = false;
    }
    const effective = currentModel();
    if (effective === model) {
        pushRecent(source, model);
        if (!quiet) toast(`已切换模型：${model}`);
    } else if (!quiet) {
        toast(`原版没有接受这个模型 ID（当前仍是 ${effective || '空'}）。该来源可能需要先连接并拉取模型列表。`, 'warning');
    }
    render();
    return effective;
}

/** 重新连接后，原版可能把不在列表里的手填模型重置成默认值；这里按用户最后一次手填的值补回 */
function reassertPin() {
    if (mainApi() !== 'openai') return;
    const source = currentSource();
    if (source === 'custom') return;
    const pin = readJson(STORE.manualPin)[source];
    if (typeof pin !== 'string' || !pin || currentModel() === pin) return;
    applyModel(pin, { quiet: true });
}

/** 用户在原版下拉框里亲手改了模型 → 放弃 Taproom 的手填置顶 */
function watchManualOverride() {
    if (!$) return;
    $(document).on('change.taproomApi', 'select[id^="model_"][id$="_select"], #azure_openai_model', function (e) {
        if (applying || !e.originalEvent) return;
        setPin(currentSource(), '');
    });
}

/* ------------------------------------------------------------------ */
/* 界面                                                                */
/* ------------------------------------------------------------------ */

const state = {
    /** @type {HTMLElement|null} */ root: null,
    /** @type {string|null} 'custom' | 'local'：同为 custom 来源时用户点选的那一个 */
    forcedTile: null,
    advanced: false,
    fetching: false,
    showDeprecated: false,
    query: '',
    /** @type {Record<string, HTMLElement>} */ el: {},
};

function toast(msg, type = 'info') {
    const t = /** @type {any} */ (window).toastr;
    if (t) t[type](escapeHtml(msg), '', { timeOut: type === 'info' ? 1800 : 4000, preventDuplicates: true });
}

export function initApiPanel() {
    const block = document.getElementById('rm_api_block');
    if (!block || state.root) return;
    build(block);
    watchManualOverride();
    const rerender = debounce(() => render(), 60);
    for (const ev of ['MAIN_API_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'CONNECTION_PROFILE_LOADED',
        'CONNECTION_PROFILE_CREATED', 'CONNECTION_PROFILE_DELETED', 'CONNECTION_PROFILE_UPDATED', 'SECRET_WRITTEN', 'SECRET_DELETED', 'SECRET_ROTATED', 'SETTINGS_UPDATED']) {
        onEvent(ev, rerender);
    }
    onEvent('CHATCOMPLETION_SOURCE_CHANGED', () => { state.forcedTile = null; });
    onEvent('ONLINE_STATUS_CHANGED', () => {
        reassertPin();
        rerender();
    });
    // 连接配置扩展的下拉框是异步插进来的；工作台始终保持在抽屉最上方
    new MutationObserver(() => {
        if (state.root && block.firstElementChild !== state.root) block.prepend(state.root);
        rerender();
    }).observe(block, { childList: true });
    const sync = () => {
        if (block.classList.contains('openDrawer')) render();
    };
    new MutationObserver(sync).observe(block, { attributes: true, attributeFilter: ['class'] });
    reassertPin();
    render();
}

function build(block) {
    const e = state.el;
    const root = h('section#neo-apiwb', { 'aria-label': 'API 连接' });

    // 状态
    e.statusDot = h('span.neo-dot');
    e.statusTitle = h('div.neo-apiwb__status-title');
    e.statusSub = h('div.neo-apiwb__status-sub');
    e.connectBtn = h('button.neo-btn', { type: 'button', onclick: () => connect() });
    e.testBtn = h('button.neo-btn.neo-btn--ghost', {
        type: 'button',
        title: '会发送一条很短的测试消息，可能产生少量费用',
        onclick: () => clickOriginal('#test_api_button'),
    }, icon('fa-vial'), '测试');
    const status = h('div.neo-apiwb__status', {},
        e.statusDot,
        h('div.neo-apiwb__status-text', {}, e.statusTitle, e.statusSub),
        h('div.neo-apiwb__status-actions', {}, e.testBtn, e.connectBtn),
    );

    // 经典接口提示
    e.legacy = h('div.neo-apiwb__legacy');

    // 连接方案
    e.profiles = h('div.neo-apiwb__profiles');

    // 服务商
    e.providers = h('div.neo-apiwb__providers', { role: 'radiogroup', 'aria-label': '服务商' });
    e.otherSource = h('select.neo-input.neo-apiwb__other', { 'aria-label': '其他聊天来源', onchange: (ev) => onPickOther(ev) });

    // 地址 + 密钥
    e.urlLabel = h('label.neo-apiwb__label', { for: 'neo-apiwb-url' });
    e.url = /** @type {HTMLInputElement} */ (h('input.neo-input#neo-apiwb-url', { type: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: 'false' }));
    e.url.addEventListener('change', () => commitUrl());
    e.url.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commitUrl(); } });
    e.urlHint = h('p.neo-apiwb__hint');
    e.urlRow = h('div.neo-apiwb__field', {}, e.urlLabel, e.url, e.urlHint);

    e.key = /** @type {HTMLInputElement} */ (h('input.neo-input#neo-apiwb-key', {
        type: 'password', autocomplete: 'off', spellcheck: 'false', 'data-lpignore': 'true', 'data-1p-ignore': 'true',
    }));
    e.key.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); connect(); } });
    e.keyEye = h('button.neo-iconbtn.neo-apiwb__eye', {
        type: 'button',
        'aria-label': '显示或隐藏刚输入的密钥',
        onclick: () => {
            e.key.type = e.key.type === 'password' ? 'text' : 'password';
            e.keyEye.replaceChildren(icon(e.key.type === 'password' ? 'fa-eye' : 'fa-eye-slash'));
        },
    }, icon('fa-eye'));
    e.keyBadge = h('span.neo-apiwb__badge');
    e.keyRow = h('div.neo-apiwb__field', {},
        h('div.neo-apiwb__labelrow', {}, h('label.neo-apiwb__label', { for: 'neo-apiwb-key', text: 'API 密钥' }), e.keyBadge),
        h('div.neo-apiwb__keywrap', {}, e.key, e.keyEye),
        h('p.neo-apiwb__hint', { text: '点「保存并连接」时交给酒馆原版密钥库保存，Taproom 不会把密钥存进浏览器。留空则沿用已保存的密钥。' }),
    );
    e.saveBtn = h('button.neo-btn.neo-apiwb__save', { type: 'button', onclick: () => connect() }, icon('fa-plug'), '保存并连接');

    const connCard = h('div.neo-card.neo-apiwb__card', {},
        h('div.neo-apiwb__cardhead', {}, h('h3', { text: '接口与密钥' })),
        e.urlRow, e.keyRow, e.saveBtn,
    );

    // 模型
    e.modelInput = /** @type {HTMLInputElement} */ (h('input.neo-input#neo-apiwb-model', {
        type: 'text', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done',
        placeholder: '输入任意模型 ID，或在下方搜索',
        'aria-describedby': 'neo-apiwb-model-hint',
    }));
    e.modelInput.addEventListener('input', () => {
        state.query = e.modelInput.value.trim();
        renderModelList();
    });
    e.modelInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && !ev.isComposing) {
            ev.preventDefault();
            commitModelInput();
        }
        if (ev.key === 'Escape') {
            e.modelInput.value = currentModel();
            state.query = '';
            renderModelList();
        }
    });
    e.modelInput.addEventListener('change', () => commitModelInput());
    e.fetchBtn = h('button.neo-btn.neo-btn--ghost', { type: 'button', onclick: () => fetchModels() });
    e.modelCurrent = h('div.neo-apiwb__current');
    e.modelHint = h('p.neo-apiwb__hint#neo-apiwb-model-hint');
    e.deprecated = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox' }));
    e.deprecated.addEventListener('change', () => {
        state.showDeprecated = e.deprecated.checked;
        renderModelList();
    });
    e.pinned = h('div.neo-apiwb__pinned');
    e.modelList = h('div.neo-list.neo-apiwb__models', { role: 'listbox', 'aria-label': '可用模型' });
    e.modelCount = h('span.neo-apiwb__count');
    const modelCard = h('div.neo-card.neo-apiwb__card', {},
        h('div.neo-apiwb__cardhead', {}, h('h3', { text: '模型' }), e.modelCount),
        e.modelCurrent,
        h('div.neo-row.neo-apiwb__modelrow', {}, e.modelInput, e.fetchBtn),
        e.modelHint,
        e.pinned,
        h('div.neo-apiwb__listhead', {},
            h('span', { text: '全部模型' }),
            h('label.neo-check', {}, e.deprecated, h('span', { text: '显示已弃用' })),
        ),
        e.modelList,
    );

    // 高级
    e.advBtn = h('button.neo-apiwb__advbtn', {
        type: 'button',
        'aria-expanded': 'false',
        onclick: () => setAdvanced(!state.advanced),
    });

    e.grid = h('div.neo-apiwb__grid', {}, connCard, modelCard);
    root.append(
        status,
        e.legacy,
        h('div.neo-apiwb__section', {}, h('div.neo-section-title', { text: '连接方案' }), e.profiles),
        h('div.neo-apiwb__section', {}, h('div.neo-section-title', { text: '服务商' }), e.providers, e.otherSource),
        e.grid,
        e.advBtn,
    );
    block.prepend(root);
    state.root = root;
    setAdvanced(false);
}

function setAdvanced(open) {
    state.advanced = open;
    document.documentElement.classList.toggle('neo-apiwb-advanced', open);
    const btn = state.el.advBtn;
    if (!btn) return;
    btn.setAttribute('aria-expanded', String(open));
    btn.replaceChildren(
        icon('fa-sliders'),
        h('span', { text: open ? '收起高级设置' : '高级设置 / 原版连接面板' }),
        h('span.neo-apiwb__advhint', { text: open ? '' : '文本补全、NovelAI、AI Horde、KoboldAI、提示词后处理、密钥管理等' }),
        icon(open ? 'fa-chevron-up' : 'fa-chevron-down'),
    );
    if (open) requestAnimationFrame(() => btn.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}

/* ---------- 渲染 ---------- */

function render() {
    if (!state.root) return;
    renderStatus();
    renderLegacy();
    renderProfiles();
    renderProviders();
    renderForm();
    renderModels();
}

function renderStatus() {
    const e = state.el;
    const online = isOnline();
    const chat = mainApi() === 'openai';
    const p = chat ? resolveProvider() : null;
    const model = chat ? currentModel() : '';
    e.statusDot.classList.toggle('is-online', online);
    e.statusTitle.textContent = online ? '已连接' : (state.fetching ? '正在连接…' : '未连接');
    // 只在未连接时显示原版给出的原因（例如「地址无效」），已连接时不重复显示
    const raw = String(getContext().onlineStatus || '');
    const detail = online || raw === 'no_connection' ? '' : raw;
    e.statusSub.textContent = chat
        ? [p?.label, model || '未选择模型', detail].filter(Boolean).join(' · ')
        : `当前使用经典接口：${document.querySelector('#main_api option:checked')?.textContent?.trim() || mainApi()}`;
    e.connectBtn.replaceChildren(icon(online ? 'fa-rotate' : 'fa-plug'), online ? '重新连接' : '连接');
    e.testBtn.hidden = !chat || !document.getElementById('test_api_button');
}

function renderLegacy() {
    const e = state.el;
    if (mainApi() === 'openai') {
        e.legacy.hidden = true;
        return;
    }
    e.legacy.hidden = false;
    e.legacy.replaceChildren(
        h('div.neo-card.neo-apiwb__legacycard', {},
            h('p', { text: '你正在使用文本补全 / NovelAI / KoboldAI 等经典接口，它们的设置在下方「高级设置」里。' }),
            h('div.neo-row', {},
                h('button.neo-btn', { type: 'button', onclick: () => { switchSource(currentSource() || 'custom'); render(); } }, '改用聊天补全（推荐）'),
                h('button.neo-btn.neo-btn--ghost', { type: 'button', onclick: () => setAdvanced(true) }, '打开高级设置'),
            ),
        ),
    );
}

function renderProfiles() {
    const box = state.el.profiles;
    const select = document.getElementById('connection_profiles');
    box.textContent = '';
    if (!(select instanceof HTMLSelectElement)) {
        box.append(h('p.neo-muted', { text: '未启用「连接配置」扩展。可在 扩展 → 管理扩展 中启用后，把常用的渠道 + 模型存成方案一键切换。' }));
        return;
    }
    const opts = readSelectOptions(select).filter(o => o.value);
    const chips = h('div.neo-chips.neo-apiwb__profilechips');
    for (const o of opts) {
        chips.append(h('button', {
            type: 'button',
            class: `neo-chip ${o.selected ? 'is-selected' : ''}`,
            'aria-pressed': String(o.selected),
            onclick: () => {
                if (o.selected) return;
                selectNative(select, o.value);
                toast(`正在切换到方案：${o.label}`);
            },
        }, o.label));
    }
    if (!opts.length) chips.append(h('span.neo-muted', { text: '还没有保存的方案。配好服务商和模型后点「新建方案」，以后一键切换。' }));
    const selected = select.value;
    const act = (label, iconName, target, needSel) => h('button.neo-chip.neo-chip--action', {
        type: 'button',
        disabled: needSel && !selected,
        onclick: () => clickOriginal(target),
    }, icon(iconName), label);
    box.append(chips, h('div.neo-chips.neo-apiwb__profileacts', {},
        act('新建方案', 'fa-plus', '#create_connection_profile', false),
        act('更新方案', 'fa-floppy-disk', '#update_connection_profile', true),
        act('重命名', 'fa-pencil', '#edit_connection_profile', true),
        act('删除', 'fa-trash-can', '#delete_connection_profile', true),
    ));
}

function renderProviders() {
    const e = state.el;
    const chat = mainApi() === 'openai';
    const active = chat ? resolveProvider() : null;
    e.providers.textContent = '';
    for (const p of PROVIDERS) {
        const on = active?.id === p.id;
        e.providers.append(h('button', {
            type: 'button',
            role: 'radio',
            'aria-checked': String(on),
            class: `neo-apiwb__provider ${on ? 'is-selected' : ''}`,
            onclick: () => pickProvider(p),
        },
        h('span.neo-apiwb__provider-icon', {}, icon(p.icon)),
        h('span.neo-apiwb__provider-text', {}, h('span.neo-apiwb__provider-name', { text: p.label }), h('span.neo-apiwb__provider-hint', { text: p.hint })),
        ));
    }
    // 其他来源：直接读原版下拉框，原版新增的来源会自动出现
    const src = document.getElementById('chat_completion_source');
    const common = new Set(PROVIDERS.map(p => p.source));
    const sel = /** @type {HTMLSelectElement} */ (e.otherSource);
    sel.textContent = '';
    const isOther = chat && active?.id.startsWith('other:');
    sel.append(h('option', { value: '', text: isOther ? `其他来源：${active.label}` : '更多聊天来源…' }));
    if (src instanceof HTMLSelectElement) {
        for (const o of readSelectOptions(src)) {
            if (common.has(o.value)) continue;
            sel.append(h('option', { value: o.value, text: o.label }));
        }
    }
    sel.value = isOther ? currentSource() : '';
    if (isOther) sel.options[0].textContent = '更多聊天来源…';
    sel.classList.toggle('is-selected', !!isOther);
}

function renderForm() {
    const e = state.el;
    const chat = mainApi() === 'openai';
    e.grid.hidden = !chat;
    const p = chat ? resolveProvider() : null;
    e.urlRow.hidden = !p || p.urlKind === 'none';
    e.keyRow.hidden = !p;
    e.saveBtn.hidden = !p;
    if (!p) return;

    if (p.urlKind !== 'none') {
        e.urlLabel.textContent = p.urlKind === 'custom' ? '接口地址 Base URL' : '接口地址（可选，反代 / 镜像）';
        e.url.placeholder = p.urlPlaceholder || '';
        if (document.activeElement !== e.url) {
            const cur = originalValue(p.urlInput);
            e.url.value = state.forcedTile === 'custom' && p.id === 'custom' && LOCAL_URL_RE.test(cur) ? '' : cur;
        }
        e.urlHint.textContent = p.urlKind === 'custom'
            ? (p.id === 'local' ? 'Ollama 默认 http://127.0.0.1:11434/v1，LM Studio 默认 http://127.0.0.1:1234/v1。' : '填中转站给的地址，通常以 /v1 结尾，Taproom 会自动拼上 /chat/completions。')
            : '留空直连官方。填写后走原版「反向代理」逻辑，首次连接会弹出确认。';
    }

    const saved = hasSecret(p);
    const label = activeSecretLabel(p);
    e.keyBadge.className = `neo-apiwb__badge ${saved ? 'is-ok' : ''}`;
    e.keyBadge.replaceChildren(icon(saved ? 'fa-circle-check' : 'fa-circle-minus'), saved ? `已保存${label ? '（' + label + '）' : ''}` : (p.keyless ? '未保存（可不填）' : '未保存'));
    e.key.placeholder = saved ? '已保存，留空沿用；输入新密钥可替换' : (p.keyless ? '本地或无鉴权服务可留空' : '粘贴 API 密钥');
}

function renderModels() {
    const e = state.el;
    const chat = mainApi() === 'openai';
    const p = chat ? resolveProvider() : null;
    const model = chat ? currentModel() : '';
    e.modelCurrent.replaceChildren(
        h('span.neo-apiwb__current-label', { text: '正在使用' }),
        h('code.neo-apiwb__current-id', { text: model || '未选择' }),
    );
    if (document.activeElement !== e.modelInput) {
        e.modelInput.value = model;
        state.query = '';
    }
    e.modelInput.disabled = !chat;
    e.fetchBtn.disabled = !chat || state.fetching;
    e.fetchBtn.replaceChildren(icon(state.fetching ? 'fa-spinner' : 'fa-arrows-rotate', state.fetching ? 'fa-spin' : ''), state.fetching ? '拉取中' : '拉取列表');
    e.fetchBtn.hidden = !!p?.noList;
    e.modelHint.textContent = !chat ? '经典接口的模型请在高级设置里选择。'
        : p?.noList ? 'Claude 官方接口不提供模型列表：从下面选，或直接输入新模型 ID 后按回车。'
            : '直接输入模型 ID 按回车即可使用；也可以先拉取列表再搜索。';
    e.deprecated.checked = state.showDeprecated;
    renderModelList();
}

function modelOptions() {
    const source = currentSource();
    if (mainApi() !== 'openai') return [];
    const sel = getModelSelectFor(source);
    if (!sel) return [];
    return readSelectOptions(sel).filter(o => o.value && !o.disabled && !(source === 'custom' && o.value === ''));
}

function renderModelList() {
    const e = state.el;
    const source = currentSource();
    const model = currentModel();
    const all = modelOptions();
    const q = state.query.toLowerCase();
    const showQuery = q && q !== model.toLowerCase();
    const matches = (o) => !showQuery || o.value.toLowerCase().includes(q) || o.label.toLowerCase().includes(q);

    // 收藏 + 最近（只显示，不改变原版选项顺序）
    const favs = listFrom(readJson(STORE.favorites), source);
    const recent = listFrom(readJson(STORE.recent), `openai:${source}`);
    const pinnedIds = [...favs, ...recent.filter(r => !favs.includes(r))].slice(0, 10);
    e.pinned.textContent = '';
    if (mainApi() === 'openai' && pinnedIds.length) {
        const chips = h('div.neo-chips');
        for (const id of pinnedIds) {
            chips.append(h('button', {
                type: 'button',
                class: `neo-chip ${id === model ? 'is-selected' : ''}`,
                title: favs.includes(id) ? '收藏' : '最近使用',
                onclick: () => applyModel(id),
            }, favs.includes(id) ? icon('fa-star', 'neo-apiwb__star') : icon('fa-clock-rotate-left'), id));
        }
        e.pinned.append(h('div.neo-apiwb__pinnedtitle', { text: '收藏与最近' }), chips);
    }

    e.modelList.textContent = '';
    let shown = 0;
    let hiddenDeprecated = 0;
    let lastGroup = null;
    const visible = all.filter(o => {
        if (!matches(o)) return false;
        if (!state.showDeprecated && DEPRECATED_RE.test(o.label) && o.value !== model) {
            hiddenDeprecated++;
            return false;
        }
        return true;
    });
    // 原版把外部接口拉到的模型放在分组末尾，这里把它们挪到最前面
    const dynamicGroups = new Set(['External', 'Other', CUSTOM_GROUP_LABEL]);
    const ordered = [
        ...visible.filter(o => o.group === CUSTOM_GROUP_LABEL),
        ...visible.filter(o => o.group === 'External'),
        ...visible.filter(o => !dynamicGroups.has(o.group) || o.group === 'Other'),
    ];
    for (const o of ordered) {
        if (shown >= LIST_LIMIT) break;
        const groupLabel = o.group === 'External' ? '接口返回' : o.group;
        if (groupLabel && groupLabel !== lastGroup) {
            e.modelList.append(h('div.neo-list__group', { text: groupLabel }));
            lastGroup = groupLabel;
        }
        e.modelList.append(modelRow(o, model, favs.includes(o.value)));
        shown++;
    }
    if (showQuery && !all.some(o => o.value === state.query)) {
        e.modelList.prepend(h('button.neo-list__item.neo-apiwb__useraw', {
            type: 'button',
            onclick: () => applyModel(state.query),
        }, icon('fa-keyboard'), h('span.neo-list__label', {}, '使用自定义模型 ', h('code', { text: state.query })), h('span.neo-list__meta', { text: '回车' })));
    }
    if (!shown && !showQuery) {
        e.modelList.append(h('p.neo-muted.neo-apiwb__empty', { text: mainApi() !== 'openai' ? '经典接口的模型在高级设置里选择。' : '还没有模型列表。点「拉取列表」，或直接在上面输入模型 ID。' }));
    }
    const total = all.length;
    e.modelCount.textContent = total ? `${total} 个${hiddenDeprecated ? `，已隐藏 ${hiddenDeprecated} 个弃用` : ''}` : '';
    if (shown >= LIST_LIMIT) e.modelList.append(h('p.neo-muted.neo-apiwb__empty', { text: `只显示前 ${LIST_LIMIT} 个，输入关键词缩小范围。` }));
}

function modelRow(o, model, fav) {
    const isSel = o.value === model;
    const star = h('span.neo-apiwb__fav', {
        role: 'button',
        tabindex: '0',
        'aria-label': fav ? '取消收藏' : '收藏',
        'aria-pressed': String(fav),
        onclick: (ev) => {
            ev.stopPropagation();
            toggleFavorite(currentSource(), o.value);
            renderModelList();
        },
        onkeydown: (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                ev.stopPropagation();
                toggleFavorite(currentSource(), o.value);
                renderModelList();
            }
        },
    }, icon(fav ? 'fa-star' : 'fa-star', fav ? 'is-fav' : 'is-off'));
    return h('div', {
        role: 'option',
        tabindex: '0',
        'aria-selected': String(isSel),
        class: `neo-list__item neo-apiwb__model ${isSel ? 'is-selected' : ''}`,
        onclick: () => applyModel(o.value),
        onkeydown: (ev) => {
            if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) {
                ev.preventDefault();
                applyModel(o.value);
            }
        },
    },
    h('span.neo-list__label', { text: o.value }),
    o.label !== o.value ? h('span.neo-list__meta', { text: o.label }) : null,
    isSel ? icon('fa-check', 'neo-list__check') : null,
    star,
    );
}

/* ---------- 交互 ---------- */

function pickProvider(p) {
    state.forcedTile = p.source === 'custom' ? p.id : null;
    switchSource(p.source);
    if (p.id === 'local' && !LOCAL_URL_RE.test(customUrl())) {
        setOriginalValue('#custom_api_url_text', p.defaultUrl, 'input');
    }
    state.el.key.value = '';
    render();
    if (p.id === 'custom' && LOCAL_URL_RE.test(customUrl())) {
        requestAnimationFrame(() => state.el.url.focus());
    }
}

function onPickOther(ev) {
    const v = /** @type {HTMLSelectElement} */ (ev.currentTarget).value;
    if (!v) return;
    state.forcedTile = null;
    switchSource(v);
    render();
}

function commitUrl() {
    const p = resolveProvider();
    if (!p?.urlInput) return;
    const v = state.el.url.value.trim();
    if (originalValue(p.urlInput) === v) return;
    setOriginalValue(p.urlInput, v, 'input');
    if (p.source === 'custom') state.forcedTile = LOCAL_URL_RE.test(v) ? 'local' : 'custom';
    render();
}

function commitModelInput() {
    const v = state.el.modelInput.value.trim();
    if (!v || v === currentModel()) return;
    applyModel(v);
    state.query = '';
    state.el.modelInput.blur();
}

/** 保存密钥（若填写）并连接：写进原版密钥框，再点原版「连接」 */
function connect() {
    if (mainApi() !== 'openai') {
        const btn = CLASSIC_CONNECT[mainApi()];
        if (btn) clickOriginal(btn);
        else setAdvanced(true);
        return;
    }
    commitUrl();
    const p = resolveProvider();
    const key = state.el.key.value.trim();
    if (key) {
        const ok = setOriginalValue(p.keyInput, key, 'input');
        if (!ok) {
            toast('找不到这个来源的原版密钥输入框，请在高级设置里填写。', 'warning');
            return;
        }
    }
    state.el.key.value = '';
    state.el.key.type = 'password';
    state.el.keyEye.replaceChildren(icon('fa-eye'));
    if (!key && !hasSecret(p) && !p.keyless && !(p.urlKind === 'proxy' && originalValue('#openai_reverse_proxy'))) {
        toast('还没有保存密钥，请先填写 API 密钥。', 'warning');
        state.el.key.focus();
        return;
    }
    startFetch();
    clickOriginal('#api_button_openai');
}

function fetchModels() {
    connect();
}

let fetchTimer = 0;
let fetchPoll = 0;
/**
 * 原版连接过程中会给 .api_button 加 disabled，结束后去掉；状态没变化时不会发 ONLINE_STATUS_CHANGED，
 * 所以这里以按钮状态为准判断连接结束。
 */
function startFetch() {
    state.fetching = true;
    clearTimeout(fetchTimer);
    clearInterval(fetchPoll);
    const btn = document.getElementById('api_button_openai');
    const started = Date.now();
    let seenBusy = false;
    fetchPoll = window.setInterval(() => {
        const busy = !!btn?.classList.contains('disabled');
        if (busy) seenBusy = true;
        if ((seenBusy && !busy) || (!seenBusy && Date.now() - started > 2500)) finishFetch();
    }, 250);
    fetchTimer = window.setTimeout(() => {
        if (state.fetching) finishFetch(true);
    }, 30000);
    render();
}

function finishFetch(timedOut = false) {
    if (!state.fetching) return;
    state.fetching = false;
    clearTimeout(fetchTimer);
    clearInterval(fetchPoll);
    if (timedOut) toast('连接超时，请检查接口地址和网络。', 'warning');
    else if (!isOnline()) toast('连接失败：请检查接口地址、密钥，或在高级设置里查看原版提示。', 'warning');
    else {
        const n = modelOptions().length;
        toast(n ? `已连接，共 ${n} 个模型可选` : '已连接');
    }
    render();
}

/**
 * 聊天内搜索。
 *
 * 原版没有聊天内搜索，长对话里找一句话只能一直往上翻（还要反复点“加载更多”）。
 * Neo 直接在当前聊天的完整记录（getContext().chat）里搜，点结果用原版的
 * /chat-jump 命令跳过去，没加载出来的消息原版会自动补加载。
 */
import { h, icon, debounce } from '../core/dom.js';
import { getContext, runSlash } from '../core/st.js';
import { NeoSheet } from './sheet.js';

const MAX_RESULTS = 200;

let lastQuery = '';

export function openSearchSheet() {
    const ctx = getContext();
    const sheet = new NeoSheet({ title: '搜索聊天', id: 'neo-search-sheet', size: 'full' });
    const input = h('input.neo-input', { type: 'search', placeholder: '输入关键词', value: lastQuery, autocomplete: 'off', enterkeyhint: 'search' });
    const opts = h('label.neo-check', {}, h('input', { type: 'checkbox', id: 'neo-search-case' }), '区分大小写');
    const info = h('div.neo-muted.neo-search__info');
    const list = h('div.neo-list');
    sheet.body.append(h('div.neo-row', {}, input), opts, info, list);

    const run = () => {
        const q = input.value.trim();
        lastQuery = q;
        list.textContent = '';
        if (!q) {
            info.textContent = ctx.chat?.length ? `本聊天共 ${ctx.chat.length} 条消息` : '当前没有打开的聊天';
            return;
        }
        const caseSensitive = /** @type {HTMLInputElement} */ (opts.querySelector('input')).checked;
        const needle = caseSensitive ? q : q.toLowerCase();
        const chat = getContext().chat || [];
        let count = 0;
        for (let i = chat.length - 1; i >= 0; i--) {
            const m = chat[i];
            const text = String(m?.mes ?? '');
            const hay = caseSensitive ? text : text.toLowerCase();
            const pos = hay.indexOf(needle);
            if (pos === -1) continue;
            count++;
            if (count <= MAX_RESULTS) list.append(resultRow(i, m, text, pos, q.length, sheet));
        }
        info.textContent = count ? `找到 ${count} 条${count > MAX_RESULTS ? `，只显示最近 ${MAX_RESULTS} 条` : ''}` : '没有找到';
    };
    input.addEventListener('input', debounce(run, 160));
    opts.addEventListener('change', run);
    sheet.open();
    run();
    input.focus({ preventScroll: true });
}

function resultRow(index, message, text, pos, len, sheet) {
    const start = Math.max(0, pos - 30);
    const end = Math.min(text.length, pos + len + 60);
    const snippet = h('span.neo-search__snippet', {},
        (start > 0 ? '…' : '') + text.slice(start, pos),
        h('mark', { text: text.slice(pos, pos + len) }),
        text.slice(pos + len, end) + (end < text.length ? '…' : ''),
    );
    return h('button.neo-list__item.neo-search__item', {
        type: 'button',
        onclick: async () => {
            sheet.close();
            document.documentElement.dataset.neoJumping = '1';
            try {
                await runSlash(`/chat-jump ${index}`);
            } finally {
                setTimeout(() => { delete document.documentElement.dataset.neoJumping; }, 1500);
            }
        },
    },
    h('span.neo-search__meta', {}, icon(message?.is_user ? 'fa-user' : 'fa-robot'), `#${index} · ${message?.name ?? ''}`),
    snippet,
    );
}

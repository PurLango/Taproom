/**
 * 安卓返回键 / 返回手势支持。
 *
 * 原版里打开任何面板后按返回键，浏览器会直接离开酒馆页面。Neo 在有面板打开时
 * 往浏览器历史里压一条记录，按返回键时先关闭最上层的面板（弹窗 → Neo 弹层 → 抽屉）。
 */

/** @type {{ key: any, close: () => void }[]} */
const layers = [];
// 当前所在的历史记录是不是 Neo 压进去的那一条。刷新页面后 state 会保留，所以从 history.state 读初值。
let hasEntry = !!history.state?.neoLayer;

function ensureEntry() {
    if (hasEntry) return;
    try {
        history.pushState({ ...history.state, neoLayer: true }, '');
        hasEntry = true;
    } catch (e) {
        console.warn('[Neo] pushState 失败', e);
    }
}

/*
 * 面板用按钮关掉时，不主动 history.back() 撤掉那条记录：back() 是异步的，
 * 和紧接着打开下一个面板的 pushState 交错时会乱序，最坏会把整个页面退回上一页。
 * 留着这条记录，下次开面板时直接复用；代价只是全部关完后再按返回键，
 * 第一下不会离开页面。安全优先。
 */
window.addEventListener('popstate', () => {
    hasEntry = !!history.state?.neoLayer;
    const top = layers.pop();
    if (!top) return;
    try {
        top.close();
    } catch (e) {
        console.warn('[Neo] 关闭面板失败', e);
    }
    if (layers.length > 0) ensureEntry();
});

export const backStack = {
    /**
     * @param {any} key
     * @param {() => void} close
     */
    push(key, close) {
        if (layers.some(l => l.key === key)) return;
        layers.push({ key, close });
        ensureEntry();
    },
    /** @param {any} key */
    remove(key) {
        const i = layers.findIndex(l => l.key === key);
        if (i === -1) return;
        layers.splice(i, 1);
    },
    has(key) {
        return layers.some(l => l.key === key);
    },
};

/**
 * 把原版弹窗（<dialog class="popup">）也纳入返回键管理：按返回等同于按 Esc。
 */
export function watchDialogs() {
    const track = (dlg) => {
        if (!(dlg instanceof HTMLDialogElement) || dlg.dataset.neoTracked) return;
        dlg.dataset.neoTracked = '1';
        const sync = () => {
            if (dlg.open) {
                backStack.push(dlg, () => {
                    const ev = new Event('cancel', { cancelable: true });
                    dlg.dispatchEvent(ev);
                    // 原版弹窗自己处理 cancel；若没有监听（非原版弹窗），兜底直接关闭
                    if (!ev.defaultPrevented && dlg.open) dlg.close();
                    if (dlg.open && dlg.isConnected) sync();
                });
            } else {
                backStack.remove(dlg);
            }
        };
        new MutationObserver(sync).observe(dlg, { attributes: true, attributeFilter: ['open'] });
        sync();
    };
    document.querySelectorAll('dialog').forEach(track);
    new MutationObserver((records) => {
        for (const r of records) {
            r.addedNodes.forEach(n => {
                if (n instanceof HTMLDialogElement) track(n);
                else if (n instanceof HTMLElement) n.querySelectorAll?.('dialog').forEach(track);
            });
            r.removedNodes.forEach(n => {
                if (n instanceof HTMLDialogElement) backStack.remove(n);
            });
        }
    }).observe(document.body, { childList: true });
}

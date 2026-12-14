/*
 * Taproom（SillyTavern 二开）— 早期引导脚本（在 <head> 中同步执行）。
 *
 * 只做一件事：在页面渲染前决定用 Taproom 界面还是经典界面，给 <html> 加上对应的类，
 * 避免页面先按经典样式画一遍再跳变。这里不碰任何酒馆数据，也不依赖任何库。
 *
 * 切换方式：
 *   - 地址栏加 ?classic  临时用经典界面（不保存）
 *   - 地址栏加 ?taproom  临时用 Taproom 界面（不保存；旧写法 ?neo 仍然有效）
 *   - Taproom 设置里切换，会写入 localStorage 'neo:settings'
 */
(function () {
    'use strict';
    var DEFAULTS = {
        mode: 'neo',          // 'neo' | 'classic'
        theme: 'neo',         // 'neo' | 'st'（跟随酒馆主题）
        perf: true,           // 性能模式：关闭毛玻璃、重阴影
        lazyMessages: true,   // 长对话加速：屏幕外消息延后绘制
        quickActions: true,   // 输入框上方的快捷操作条
        declutter: true,      // 隐藏已弃用/少用入口
        hideNavOnType: true,  // 打字时收起底部导航
    };
    var settings = {};
    try {
        settings = JSON.parse(localStorage.getItem('neo:settings') || '{}') || {};
    } catch (e) {
        settings = {};
    }
    if (typeof settings !== 'object' || Array.isArray(settings)) settings = {};
    for (var k in DEFAULTS) {
        if (!(k in settings)) settings[k] = DEFAULTS[k];
    }

    var query = '';
    try { query = window.location.search || ''; } catch (e) { /* ignore */ }
    var mode = settings.mode;
    if (/[?&]classic(=|&|$)/.test(query)) mode = 'classic';
    if (/[?&](taproom|neo)(=|&|$)/.test(query)) mode = 'neo';

    window.__NEO_BOOT__ = { settings: settings, mode: mode, defaults: DEFAULTS };

    // 读完就把 ?classic / ?taproom / ?neo 从地址里去掉。
    // 原因：页面有 <base href="/">，地址里带查询参数时，jQuery UI 的标签页（背景面板）
    // 会把 "#bg_global_tab" 当成外部链接，把整页再加载一遍塞进面板里，出现两套界面。
    try {
        if (/[?&](classic|taproom|neo)(=|&|$)/.test(query) && window.history && history.replaceState) {
            var rest = query.replace(/^\?/, '').split('&').filter(function (p) {
                return p && !/^(classic|taproom|neo)(=|$)/.test(p);
            }).join('&');
            history.replaceState(history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
        }
    } catch (e) { /* ignore */ }

    // 用户在 Taproom 连接页手填过的模型 ID：在原版读取设置之前补进对应的原版下拉框，
    // 否则原版加载设置时找不到这个选项，会把模型重置为空。经典界面同样需要，所以放在模式判断之前。
    try {
        var customModels = JSON.parse(localStorage.getItem('neo:customModels') || '{}');
        if (customModels && typeof customModels === 'object' && !Array.isArray(customModels)) {
            document.addEventListener('DOMContentLoaded', function () {
                for (var id in customModels) {
                    var list = customModels[id];
                    var sel = document.getElementById(id);
                    if (!Array.isArray(list) || !sel || sel.tagName !== 'SELECT') continue;
                    var group = sel.querySelector('optgroup[data-taproom="custom"]');
                    if (!group) {
                        group = document.createElement('optgroup');
                        group.label = 'Taproom 自定义';
                        group.setAttribute('data-taproom', 'custom');
                        sel.appendChild(group);
                    }
                    for (var i = 0; i < list.length; i++) {
                        var v = list[i];
                        if (typeof v !== 'string' || !v) continue;
                        var exists = false;
                        for (var j = 0; j < sel.options.length; j++) {
                            if (sel.options[j].value === v) { exists = true; break; }
                        }
                        if (exists) continue;
                        var opt = document.createElement('option');
                        opt.value = v;
                        opt.textContent = v;
                        group.appendChild(opt);
                    }
                }
            });
        }
    } catch (e) { /* ignore */ }

    // 品牌：浏览器标签标题与图标统一为 Taproom（不改 index.html，两种界面都生效）
    try {
        document.title = 'Taproom';
        var setIcon = function () {
            document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]').forEach(function (link) {
                link.remove();
            });
            [32, 64, 256].forEach(function (size) {
                var icon = document.createElement('link');
                icon.rel = size === 256 ? 'apple-touch-icon' : 'icon';
                icon.type = 'image/png';
                icon.sizes = size + 'x' + size;
                icon.href = 'neo/assets/taproom-' + (size === 256 ? 'logo-' : 'favicon-') + size + '.png';
                document.head.appendChild(icon);
            });
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setIcon);
        else setIcon();
    } catch (e) { /* ignore */ }

    var root = document.documentElement;
    if (mode !== 'neo') {
        root.classList.add('neo-classic');
        return;
    }
    root.classList.add('neo');
    if (settings.theme === 'neo') root.classList.add('neo-theme');
    if (settings.perf) root.classList.add('neo-perf');
    if (settings.lazyMessages) root.classList.add('neo-lazy');
    if (settings.declutter) root.classList.add('neo-declutter');
    if (settings.quickActions) root.classList.add('neo-quick');
    if (settings.hideNavOnType) root.classList.add('neo-hide-nav-on-type');

    // The native loader removes #preloader when initialization finishes.
    var splash = document.createElement('div');
    splash.id = 'tp-splash';
    splash.setAttribute('role', 'status');
    var mark = new Image(112, 112);
    mark.alt = '';
    mark.src = 'neo/assets/taproom-logo-256.png';
    mark.onerror = function () { mark.hidden = true; };
    splash.append(mark, 'Taproom');
    root.classList.add('tp-starting');

    function dismiss() {
        observer.disconnect();
        clearTimeout(deadline);
        root.classList.remove('tp-starting');
        splash.addEventListener('transitionend', function () { splash.remove(); }, { once: true });
        setTimeout(function () { splash.remove(); }, 400);
    }

    var preloader;
    var observer = new MutationObserver(function () {
        if (!document.body) return;
        if (!splash.isConnected) {
            observer.disconnect();
            observer.observe(document.body, { childList: true });
            document.body.appendChild(splash);
        }
        if (!preloader) preloader = document.getElementById('preloader');
        if (preloader && !preloader.isConnected) dismiss();
    });
    observer.observe(root, { childList: true });
    var deadline = setTimeout(function () {
        document.getElementById('preloader')?.remove();
        dismiss();
    }, 30000);

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && settings.theme === 'neo') meta.setAttribute('content', '#13110f');
})();

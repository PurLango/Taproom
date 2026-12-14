/**
 * 访问酒馆原版公开接口的唯一入口。Neo 只通过这些公开接口（与插件用的是同一套）
 * 读取状态和执行操作，不改原版内部变量。
 */
import { eventSource, event_types } from '../../script.js';
import { getContext as stGetContext } from '../../scripts/st-context.js';

/** 每次调用都取最新快照（getContext 返回的是调用时刻的值） */
export function getContext() {
    return stGetContext();
}

/**
 * 订阅原版事件
 * @param {string} name event_types 的键名，例如 'CHAT_CHANGED'
 * @param {(...args: any[]) => void} handler
 */
export function onEvent(name, handler) {
    const type = event_types[name];
    if (!type) {
        console.debug('[Neo] 当前版本没有事件', name);
        return () => {};
    }
    eventSource.on(type, handler);
    return () => eventSource.removeListener(type, handler);
}

/**
 * 执行斜杠命令（与在输入框里输入一样，走原版的执行器）
 * @param {string} command
 */
export async function runSlash(command) {
    const ctx = getContext();
    if (typeof ctx.executeSlashCommandsWithOptions === 'function') {
        return ctx.executeSlashCommandsWithOptions(command, { handleParserErrors: true, handleExecutionErrors: true });
    }
    return ctx.executeSlashCommands?.(command);
}

export { eventSource, event_types };

// ============================================
// dbg.js — 极轻量诊断上报（开发期用）
// 手机端把关键状态 POST 回电脑上的调试接收端（adb reverse 到 127.0.0.1:18301），
// 任何失败都静默吞掉：没开接收端时对演出零影响。
// ============================================

const EP = 'http://127.0.0.1:18301/vnl';
let enabled = true;

export function setEnabled(v) { enabled = !!v; }

// 只保留能区分来源的部分：协议 + 末尾片段，避免把 dataURL 整段传上去
export function shortSrc(src) {
    const s = String(src || '');
    if (!s) return '(none)';
    if (s.startsWith('data:')) return 'data:' + s.slice(5, 20) + '…' + s.length;
    if (s.startsWith('blob:')) return 'blob:' + s.slice(-24);
    return s.length > 90 ? s.slice(0, 60) + '…' + s.slice(-24) : s;
}

export function report(tag, data) {
    if (!enabled) return;
    try {
        fetch(EP, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({ tag, t: Date.now() }, data)),
            keepalive: true,
        }).catch(() => { /* 没有接收端，正常情况 */ });
    } catch (e) { /* ignore */ }
}

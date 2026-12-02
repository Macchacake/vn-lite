// ============================================
// bbs.js — 柏宝书每楼生图提示词的桥接层
//
// 柏宝书的摘要触发点是「下一轮生成开始」(USER_MESSAGE_RENDERED / GENERATION_STARTED)，
// 也就是第 N 楼的画面方案要等你发第 N+1 楼时才写进叶子。
// 而 vn-lite 是在 GENERATION_ENDED 就把这一楼追加成一幕 —— 那一刻叶子还不存在。
//
// 所以这里做两段式：
//   1) 追加这一幕时能读到就直接用；
//   2) 读不到就登记「待回填」，等柏宝书写完叶子广播变更（或下一幕开始时兜底扫一遍）再补。
// 回填是幂等的：背景同提示词不重写、CG 与物品图都会去重，重复触发不会多花显卡时间。
// ============================================

const KEEP_FLOORS = 60;   // 最多记住最近多少幕的剧本（回填时用来定位场景）
const WAIT_FLOORS = 5;    // 只等最近几幕，更早的楼多半压根没有摘要（番外/被跳过）

export function createBbsBridge(deps) {
    const getSettings = deps.getSettings;
    const saveSettings = deps.saveSettings || (() => {});
    const art = deps.art;
    const getApi = deps.getApi || (() => globalThis.STBaiBaiBook);

    const floors = new Map();   // mesid -> 这一幕的剧本
    const waiting = new Set();  // 还在等画面方案的 mesid
    let timer = 0;
    let cgChain = Promise.resolve();
    let bindTries = 0;
    let bound = false;
    let boundApi = null;

    function readPlan(mesid) {
        try {
            const api = getApi();
            if (!api) return null;
            if (typeof api.getFloorImages === 'function') return api.getFloorImages(mesid);
            return null;
        } catch (e) {
            return null;   // 柏宝书没装/没就绪/这楼没摘要：静默跳过
        }
    }

    function remember(mesid, script) {
        floors.set(mesid, script);
        while (floors.size > KEEP_FLOORS) {
            const oldest = floors.keys().next().value;
            floors.delete(oldest);
        }
    }

    /** 追加一幕时调用：读到就用，读不到排队。返回是否当场应用。 */
    function apply(script, mesid) {
        if (!script || typeof mesid !== 'number') return false;
        remember(mesid, script);
        // 只等最近几幕：更早的楼要是压根没摘要，别一直挂着
        for (const m of Array.from(waiting)) {
            if (mesid - m >= WAIT_FLOORS) waiting.delete(m);
        }
        const plan = readPlan(mesid);
        if (!plan) {
            waiting.add(mesid);
            return false;
        }
        waiting.delete(mesid);
        applyPlan(plan, script);
        return true;
    }

    /** 把欠着的楼层补上（柏宝书变更广播 / 下一幕开始的兜底）。 */
    function flush() {
        if (!waiting.size) return 0;
        let done = 0;
        for (const mesid of Array.from(waiting)) {
            const script = floors.get(mesid);
            if (!script) { waiting.delete(mesid); continue; }
            const plan = readPlan(mesid);
            if (!plan) continue;
            waiting.delete(mesid);
            try { applyPlan(plan, script); done++; } catch (e) { /* 回填失败不影响演出 */ }
        }
        return done;
    }

    function flushSoon(delay) {
        clearTimeout(timer);
        timer = setTimeout(flush, delay || 600);
    }

    function applyPlan(plan, script) {
        const S = getSettings();
        if (!S || !plan) return;

        // 1) 背景：英文提示词挂到本幕出现的场景上，旧图缓存清掉让它按新提示词重画
        if (plan.bg && plan.bg.prompt) {
            if (!S.bbsBg) S.bbsBg = {};
            const scenes = (script.segments || [])
                .filter(seg => seg && seg.t === 'dir' && seg.scene)
                .map(seg => seg.scene);
            const cap = String(plan.bg.caption || '').trim();
            // 只给「名字对得上」的场景用这张背景；一幕里换了场地时不能全盖同一张
            let targets = cap ? scenes.filter(n => n.includes(cap) || cap.includes(n)) : [];
            if (!targets.length && scenes.length) targets = [scenes[0]];
            let changed = false;
            for (const name of new Set(targets)) {
                if (S.bbsBg[name] === plan.bg.prompt) continue;
                S.bbsBg[name] = plan.bg.prompt;
                if (S.artCache && S.artCache.bg) delete S.artCache.bg[name];
                changed = true;
                // 迟到回填：这一幕可能已经演过/正在演，直接补一张（舞台自己会换图）
                if (S.preGen && art && typeof art.ensureBg === 'function') {
                    try { art.ensureBg(name); } catch (e) { /* 忽略 */ }
                }
            }
            if (changed) saveSettings();
        }

        // 2) 新关键物品：英文提示词写进物品提示词库，补一张物品图
        if (S.bbsItem && S.preGen && Array.isArray(plan.items)) {
            let itemChanged = false;
            for (const it of plan.items) {
                const name = it && String(it.name || '').trim();
                const prompt = it && String(it.prompt || '').trim();
                if (!name || !prompt) continue;
                if (!S.artPrompts) S.artPrompts = {};
                if (S.artPrompts[name] === prompt) continue;
                S.artPrompts[name] = prompt;
                itemChanged = true;
                if (art && typeof art.ensureItem === 'function') {
                    try { art.ensureItem(name); } catch (e) { /* 忽略 */ }
                }
            }
            if (itemChanged) saveSettings();
        }

        // 3) CG：串行排队生成，进图集
        if (!S.bbsCg || !S.sdOn || !S.autoArt || !art || typeof art.cg !== 'function') return;
        const list = Array.isArray(plan.cg) ? plan.cg.slice(0, 4) : [];
        for (const it of list) {
            const prompt = it && it.prompt;
            if (!prompt) continue;
            cgChain = cgChain.then(() => art.cg(prompt)).catch(() => {});
        }
    }

    /** 订阅柏宝书的变更广播；它可能比本扩展晚加载，取不到就隔几秒再试。 */
    function bind() {
        if (bound) return true;
        const api = getApi();
        if (api && typeof api.subscribe === 'function') {
            try {
                api.subscribe(() => flushSoon(800));
                bound = true;
                boundApi = api;
                return true;
            } catch (e) { /* 走下面的事件兜底 */ }
        }
        try {
            if (typeof window !== 'undefined' && !window.__vnlBbsChangedHooked) {
                window.__vnlBbsChangedHooked = true;
                window.addEventListener('st-baibai-book:changed', () => flushSoon(800));
            }
        } catch (e) { /* 非浏览器环境忽略 */ }
        if (bindTries++ < 40) setTimeout(bind, 3000);
        return false;
    }

    function reset() {
        floors.clear();
        waiting.clear();
        clearTimeout(timer);
    }

    return {
        apply,
        flush,
        flushSoon,
        bind,
        reset,
        // 供调试/测试
        pendingCount: () => waiting.size,
        knownFloors: () => floors.size,
        isBound: () => bound,
        _boundApi: () => boundApi,
    };
}

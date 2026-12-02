// 柏宝书桥接层（src/bbs.js）的逻辑测试：不需要酒馆、不需要柏宝书、不需要显卡。
// 跑法：node tools/test-bbs.mjs

import { createBbsBridge } from '../src/bbs.js';

let pass = 0, fail = 0;
function ok(cond, name, extra) {
    if (cond) { pass++; console.log('  ✓ ' + name); }
    else { fail++; console.log('  ✗ ' + name + (extra ? ' → ' + JSON.stringify(extra) : '')); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b }); }
const tick = () => new Promise(r => setTimeout(r, 0));

function makeWorld() {
    const S = {
        sdOn: true, autoArt: true, preGen: true, bbsCg: true, bbsItem: true,
        bbsBg: {}, artPrompts: {}, artCache: { bg: {}, char: {}, item: {}, cg: {} },
    };
    const calls = { ensureBg: [], ensureItem: [], cg: [], save: 0 };
    const art = {
        ensureBg: (k) => { calls.ensureBg.push(k); return true; },
        ensureItem: (k) => { calls.ensureItem.push(k); return true; },
        cg: (p) => { calls.cg.push(p); return Promise.resolve({ url: 'x' }); },
    };
    const plans = new Map();
    const listeners = [];
    const api = {
        getFloorImages: (mesid) => plans.get(mesid) || null,
        subscribe: (fn) => { listeners.push(fn); return () => {}; },
        fire: () => listeners.forEach(fn => fn()),
    };
    const bbs = createBbsBridge({
        getSettings: () => S,
        saveSettings: () => { calls.save++; },
        art,
        getApi: () => api,
    });
    return { S, calls, art, plans, api, bbs };
}

const sceneScript = (...scenes) => ({
    segments: scenes.map(s => ({ t: 'dir', scene: s })),
});

console.log('\n[1] 摘要还没来：登记待回填，不产图');
{
    const { bbs, calls, S } = makeWorld();
    const applied = bbs.apply(sceneScript('归雁客栈'), 10);
    eq(applied, false, '没方案时 apply 返回 false');
    eq(bbs.pendingCount(), 1, '进入待回填队列');
    eq(calls.ensureBg.length, 0, '没有提前生图');
    eq(calls.cg.length, 0, '没有提前出 CG');
    eq(bbs.flush(), 0, '方案没来时 flush 什么也不做');
    eq(bbs.pendingCount(), 1, '仍留在队列里');
    eq(S.bbsBg, {}, '背景表没被写脏');
}

console.log('\n[2] 摘要迟到：flush 把背景/CG/物品补上');
{
    const { bbs, calls, S, plans } = makeWorld();
    bbs.apply(sceneScript('归雁客栈', '后院'), 10);
    plans.set(10, {
        bg: { caption: '后院', prompt: 'courtyard, moonlight, lanterns' },
        cg: [{ prompt: 'cg-a' }, { prompt: 'cg-b' }],
        items: [{ name: '青铜钥匙', prompt: 'bronze key, ornate' }],
    });
    eq(bbs.flush(), 1, 'flush 补上一楼');
    eq(bbs.pendingCount(), 0, '队列已清空');
    eq(S.bbsBg, { 后院: 'courtyard, moonlight, lanterns' }, '背景只挂到名字匹配的场景');
    eq(calls.ensureBg, ['后院'], '直接补画了那张背景');
    eq(S.artPrompts['青铜钥匙'], 'bronze key, ornate', '物品提示词入库');
    eq(calls.ensureItem, ['青铜钥匙'], '补画了物品图');
    await tick();
    eq(calls.cg, ['cg-a', 'cg-b'], 'CG 按序进队列');
    eq(calls.save >= 2, true, '有改动会落盘');
}

console.log('\n[3] 重复触发幂等：不会重复生图/重复落盘');
{
    const { bbs, calls, S, plans } = makeWorld();
    const script = sceneScript('归雁客栈');
    bbs.apply(script, 10);
    plans.set(10, { bg: { caption: '归雁客栈', prompt: 'inn, warm light' }, cg: [{ prompt: 'cg-a' }] });
    bbs.flush();
    const saveAfter1 = calls.save;
    const bgAfter1 = calls.ensureBg.length;
    bbs.apply(script, 10);       // 同一楼再应用一次（重播/重复事件）
    bbs.flush();
    await tick();
    eq(S.bbsBg['归雁客栈'], 'inn, warm light', '提示词没变');
    eq(calls.ensureBg.length, bgAfter1, '背景没有重复排队');
    eq(calls.save, saveAfter1, '没有多余落盘');
}

console.log('\n[4] 没写 caption：退回本幕第一个场景');
{
    const { bbs, calls, S, plans } = makeWorld();
    bbs.apply(sceneScript('天台', '楼梯间'), 12);
    plans.set(12, { bg: { prompt: 'rooftop, dusk' } });
    bbs.flush();
    eq(S.bbsBg, { 天台: 'rooftop, dusk' }, '只挂第一个场景');
    eq(calls.ensureBg, ['天台'], '只画一张');
}

console.log('\n[5] 只等最近 5 幕：更早的楼自动放弃');
{
    const { bbs, S } = makeWorld();
    for (let i = 10; i <= 16; i++) bbs.apply(sceneScript('房间'), i);
    eq(bbs.pendingCount(), 5, '队列只留最近 5 幕');
    eq(bbs.knownFloors(), 7, '剧本表仍记着（供回填定位）');
    eq(S.bbsBg, {}, '全程没有写背景');
}

console.log('\n[6] 开关生效：关掉 bbsCg / 关掉 preGen 就不干活');
{
    const a = makeWorld();
    a.S.bbsCg = false;
    a.bbs.apply(sceneScript('房间'), 20);
    a.plans.set(20, { bg: { caption: '房间', prompt: 'room' }, cg: [{ prompt: 'cg-x' }] });
    a.bbs.flush();
    await tick();
    eq(a.calls.cg, [], 'bbsCg 关闭后不出 CG');
    eq(a.calls.ensureBg, ['房间'], '背景照旧');

    const b = makeWorld();
    b.S.preGen = false;
    b.bbs.apply(sceneScript('房间'), 21);
    b.plans.set(21, { bg: { caption: '房间', prompt: 'room2' }, items: [{ name: '灯', prompt: 'lamp' }] });
    b.bbs.flush();
    eq(b.calls.ensureBg, [], 'preGen 关闭后不预生成背景');
    eq(b.calls.ensureItem, [], 'preGen 关闭后不生成物品图');
    eq(b.S.bbsBg['房间'], 'room2', '提示词仍然记下来（下次手动重画可用）');
}

console.log('\n[7] 订阅：柏宝书广播后自动回填');
{
    const { bbs, api, plans, calls } = makeWorld();
    eq(bbs.bind(), true, '订阅成功');
    bbs.apply(sceneScript('走廊'), 30);
    plans.set(30, { bg: { caption: '走廊', prompt: 'corridor, flickering' } });
    api.fire();
    await new Promise(r => setTimeout(r, 900));   // flushSoon 默认 800ms
    eq(calls.ensureBg, ['走廊'], '广播触发了回填');
    eq(bbs.pendingCount(), 0, '队列清空');
}

console.log('\n[8] 换聊天：reset 清空待回填');
{
    const { bbs } = makeWorld();
    bbs.apply(sceneScript('房间'), 40);
    eq(bbs.pendingCount(), 1, '先有 1 条待回填');
    bbs.reset();
    eq(bbs.pendingCount(), 0, 'reset 后清空');
    eq(bbs.knownFloors(), 0, '剧本表也清空');
}

console.log('\n[9] 柏宝书没装：静默跳过，不抛错');
{
    const S = { sdOn: true, autoArt: true, preGen: true, bbsCg: true, bbsItem: true, bbsBg: {}, artPrompts: {} };
    const bbs = createBbsBridge({
        getSettings: () => S,
        saveSettings: () => {},
        art: { ensureBg: () => {}, ensureItem: () => {}, cg: () => Promise.resolve() },
        getApi: () => null,
    });
    let err = null;
    try { bbs.apply(sceneScript('房间'), 50); bbs.flush(); } catch (e) { err = e; }
    eq(err, null, '不抛异常');
    eq(bbs.pendingCount(), 1, '登记成待回填，等柏宝书加载');
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
process.exit(fail ? 1 : 0);

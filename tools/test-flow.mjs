// 「实时插图」链路的逻辑测试：模型输出 [cg:…] → 解析成插画段 → 舞台会去画。
// 跑法：node tools/test-flow.mjs

import { parseMessage } from '../src/parser.js';

let pass = 0, fail = 0;
const ok = (c, n, extra) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (extra ? ' → ' + JSON.stringify(extra) : '')); } };

const reply = [
    '[scene:教室]',
    '夕阳斜进窗框，灰尘在光柱里慢慢转。',
    '[char:郑辰|平静]',
    '「这个，给你。」他把信封递过来。',
    '[cg:a boy handing a letter in a classroom, sunset light, close-up]',
    '[choice:接过来|装作没看见]',
].join('\n');

console.log('\n[1] [cg:] 变成插画段，位置在正文之后');
{
    const s = parseMessage(reply, { autoChoice: false });
    ok(s && s.usable, '整段可演');
    const cg = (s.segments || []).filter(x => x.t === 'cg');
    ok(cg.length === 1, '有且只有一张插画', cg);
    ok(cg[0].prompt.startsWith('a boy handing a letter'), '提示词原样带过来', cg[0].prompt);
    const iCg = s.segments.findIndex(x => x.t === 'cg');
    const iChoice = s.segments.findIndex(x => x.t === 'choice');
    ok(iCg < iChoice, '插画排在选项之前（先看图再选）', { iCg, iChoice });
    ok(s.segments.some(x => x.t === 'dir' && x.scene === '教室'), '场景照常解析');
}

console.log('\n[2] 没有 [cg:] 的回复：不硬造插画（避免乱画）');
{
    const s = parseMessage('[scene:走廊]\n她没说话，只是摇头。\n[choice:追问|沉默]', { autoChoice: false });
    ok(s && s.usable, '可演');
    ok(!(s.segments || []).some(x => x.t === 'cg'), '没有插画段');
}

console.log('\n[3] 中文标签/全角冒号也能认（手机输入法容易打成全角）');
{
    const s = parseMessage('【cg：a girl standing under the rain, night】\n【choice：走|等】', { autoChoice: false });
    const cg = (s.segments || []).filter(x => x.t === 'cg');
    ok(cg.length === 1, '全角标签同样识别', cg.map(x => x.prompt));
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
process.exit(fail ? 1 : 0);

// 画风预设出样图：同一人物、同一种子，逐个预设跑一张，用来肉眼对比画风差异。
// 用法：node tools/test-styles.mjs [base] [preset1,preset2,...]
import { STYLE_PRESETS } from '../src/styles.js';

const BASE = (process.argv[2] || 'http://127.0.0.1:8189').replace(/\/+$/, '');
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const UNET = process.argv[5] || 'anima-base-v1.0.safetensors';
const TURBO = /turbo/i.test(UNET);

const ANIMA_POS = 'masterpiece, best quality, very aesthetic, very awa, absurdres, highres, score_9, score_8, score_7, ultra detailed, year 2026, newest, no text, ';
const ANIMA_NEG_CORE = 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, chromatic aberration, watermark, signature, username, text, logo, white border, letterbox, bad hands, extra fingers, fused fingers, missing fingers';
const SOLO = 'solo focus, single character, only one person';
const MULTI_NEG = '2boys, 2girls, multiple boys, multiple girls, duo, two people, extra person, pair, two figures, side by side, clone, mirror image, collage, comic panel, split image, letterbox, white margin';
// 固定测试人物：黑发、眼镜、风衣 —— 之前判断「画风好不好看」用的就是这张脸
// 第 4 个参数可以覆盖人物，用来试不同题材（例如「1girl, hoodie…」）
const HERO = process.argv[4] || '1boy, black hair, short hair, blue eyes, glasses, trench coat, necktie, adult, tall, slim';
const TPL = 'full body, standing, front view, looking at viewer, feet visible';

const joinTags = (list) => {
    const seen = new Set(), out = [];
    for (const part of list) {
        if (!part) continue;
        for (const raw of String(part).split(',')) {
            const t = raw.trim();
            if (!t) continue;
            const k = t.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k); out.push(t);
        }
    }
    return out.join(', ');
};

function wf(prompt, neg, prefix, seed = 20261202, cfg = 4.5, sampler = 'er_sde', sched = 'simple', steps = 30) {
    return {
        '4': { class_type: 'UNETLoader', inputs: { unet_name: UNET, weight_dtype: 'default' } },
        '40': { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: 3.0 } },
        '41': { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_06b_base.safetensors', type: 'stable_diffusion', device: 'default' } },
        '42': { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_vae.safetensors' } },
        '3': { class_type: 'KSampler', inputs: { seed, steps: TURBO ? 12 : steps, cfg: TURBO ? 1.0 : cfg, sampler_name: TURBO ? 'euler' : sampler, scheduler: TURBO ? 'simple' : sched, denoise: 1, model: ['40', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
        '5': { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
        '6': { class_type: 'CLIPTextEncode', inputs: { text: ANIMA_POS + prompt, clip: ['41', 0] } },
        '7': { class_type: 'CLIPTextEncode', inputs: { text: joinTags([neg, MULTI_NEG]), clip: ['41', 0] } },
        '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['42', 0] } },
        '9': { class_type: 'SaveImage', inputs: { filename_prefix: prefix, images: ['8', 0] } },
    };
}

async function submit(w) {
    const r = await fetch(BASE + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: w }) });
    const j = await r.json();
    if (!j.prompt_id) throw new Error('提交失败：' + JSON.stringify(j).slice(0, 300));
    return j.prompt_id;
}

async function wait(id, ms = 300000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
        const rec = (await (await fetch(BASE + '/history/' + id)).json())[id];
        if (rec && rec.status && (rec.status.status_str === 'success' || rec.status.completed)) {
            const files = [];
            for (const o of Object.values(rec.outputs || {})) for (const f of (o.images || [])) files.push(f.filename);
            return files;
        }
        await new Promise(r => setTimeout(r, 1500));
    }
    throw new Error('超时');
}

const ids = ONLY || ['otome', 'bm_mix', 'shale', 'gacha', 'huke', 'softpaint'];
for (const id of ids) {
    const p = STYLE_PRESETS[id];
    if (!p) { console.log('跳过未知预设', id); continue; }
    const pos = joinTags([SOLO, HERO, p.artist, 'detailed face', TPL, p.tail]);
    const neg = joinTags([p.neg, p.artist ? '' : 'artist name', ANIMA_NEG_CORE]);
    const t0 = Date.now();
    const pid = await submit(wf(pos, neg, 'sty_' + id + (UNET.includes('aesthetic') ? '_aes' : (TURBO ? '_turbo' : '')), 20261202, p.cfg || 4.5, p.sampler || 'er_sde', p.sched || 'simple', p.steps || 30));
    const files = await wait(pid);
    console.log(`[${id}] ${p.label} → ${files.join(', ')}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}

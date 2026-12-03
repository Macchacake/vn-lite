// 单张出图：任意 unet + 任意画风预设 + 自定步数/CFG/采样器，用来调参。
// 用法：node tools/test-one.mjs <unet> <preset> <steps> <cfg> <sampler> [scheduler] [tag] [hero]
import { STYLE_PRESETS } from '../src/styles.js';

const BASE = 'http://127.0.0.1:8189';
const UNET = process.argv[2] || 'anima-aesthetic-v1.1.safetensors';
const PRESET = process.argv[3] || 'bm_mix';
const STEPS = Number(process.argv[4] || 12);
const CFG = Number(process.argv[5] || 1.0);
const SAMPLER = process.argv[6] || 'euler';
const SCHED = process.argv[7] || 'simple';
const TAG = process.argv[8] || 'one';
const HERO = process.argv[9] || '1girl, solo, black hair, short ponytail, orange hoodie, grey shorts, sneakers, headphones, baseball cap, smile, standing, one hand in pocket';

const ANIMA_POS = 'masterpiece, best quality, very aesthetic, very awa, absurdres, highres, score_9, score_8, score_7, ultra detailed, year 2026, newest, no text, ';
const ANIMA_NEG = 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, chromatic aberration, watermark, signature, username, text, logo, white border, letterbox, bad hands, extra fingers, fused fingers, missing fingers';
const SOLO = 'solo focus, single character, only one person';
const MULTI_NEG = '2boys, 2girls, multiple boys, multiple girls, duo, two people, extra person, pair, two figures, side by side, clone, mirror image, collage, comic panel, split image, letterbox, white margin';
const TPL = 'full body, standing, front view, looking at viewer, feet visible';

const joinTags = (list) => {
    const seen = new Set(), out = [];
    for (const part of list) {
        if (!part) continue;
        for (const raw of String(part).split(',')) {
            const t = raw.trim(); if (!t) continue;
            const k = t.toLowerCase(); if (seen.has(k)) continue;
            seen.add(k); out.push(t);
        }
    }
    return out.join(', ');
};

const p = STYLE_PRESETS[PRESET] || STYLE_PRESETS.bm_mix;
const pos = joinTags([SOLO, HERO, p.artist, 'detailed face', TPL, p.tail]);
const neg = joinTags([p.neg, p.artist ? '' : 'artist name', ANIMA_NEG, MULTI_NEG]);

const wf = (seed = 20261203) => ({
    '4': { class_type: 'UNETLoader', inputs: { unet_name: UNET, weight_dtype: 'default' } },
    '40': { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: 3.0 } },
    '41': { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_06b_base.safetensors', type: 'stable_diffusion', device: 'default' } },
    '42': { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_vae.safetensors' } },
    '3': { class_type: 'KSampler', inputs: { seed, steps: STEPS, cfg: CFG, sampler_name: SAMPLER, scheduler: SCHED, denoise: 1, model: ['40', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
    '5': { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
    '6': { class_type: 'CLIPTextEncode', inputs: { text: ANIMA_POS + pos, clip: ['41', 0] } },
    '7': { class_type: 'CLIPTextEncode', inputs: { text: neg, clip: ['41', 0] } },
    '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['42', 0] } },
    '9': { class_type: 'SaveImage', inputs: { filename_prefix: `sty_${TAG}`, images: ['8', 0] } },
});

const r = await fetch(BASE + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: wf() }) });
const j = await r.json();
if (!j.prompt_id) throw new Error('提交失败：' + JSON.stringify(j).slice(0, 500));
const id = j.prompt_id;
const t0 = Date.now();
while (Date.now() - t0 < 600000) {
    const rec = (await (await fetch(BASE + '/history/' + id)).json())[id];
    if (rec?.status?.status_str === 'error') {
        const err = (rec.status.messages || []).find(m => m[0] === 'execution_error');
        console.log('执行错误：' + JSON.stringify(err && err[1]).slice(0, 600));
        process.exit(1);
    }
    if (rec?.status?.status_str === 'success' || rec?.status?.completed) {
        const files = [];
        for (const o of Object.values(rec.outputs || {})) for (const f of (o.images || [])) files.push(f.filename);
        console.log(`${UNET} | ${PRESET} ${STEPS}步 CFG${CFG} ${SAMPLER}/${SCHED} → ${files.join(',')} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
        process.exit(0);
    }
    await new Promise(r => setTimeout(r, 1500));
}
console.log('超时');
process.exit(1);

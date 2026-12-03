// 测试「一体化 checkpoint」（含 UNET + text encoder + VAE 的单个 safetensors）。
// 用法：node tools/test-aio.mjs <host> <preset> <steps> <cfg> <sampler> <ckpt>
//   node tools/test-aio.mjs http://127.0.0.1:8189 bm_mix 12 1.0 euler nArnima-Turbo-AIO.safetensors
import { STYLE_PRESETS } from '../src/styles.js';

const BASE = (process.argv[2] || 'http://127.0.0.1:8189').replace(/\/+$/, '');
const PRESET = process.argv[3] || 'bm_mix';
const STEPS = Number(process.argv[4] || 12);
const CFG = Number(process.argv[5] || 1.0);
const SAMPLER = process.argv[6] || 'euler';
const CKPT = process.argv[7] || 'nArnima-Turbo-AIO.safetensors';
const SCHED = process.env.SCHED || 'simple';
const TAG = process.env.TAG || 'aio';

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
            const t = raw.trim();
            if (!t) continue;
            const k = t.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k); out.push(t);
        }
    }
    return out.join(', ');
};

const p = STYLE_PRESETS[PRESET] || STYLE_PRESETS.bm_mix;
const HERO = '1girl, solo, black hair, short ponytail, orange hoodie, grey shorts, sneakers, headphones, baseball cap, smile, standing, one hand in pocket';
const pos = joinTags([SOLO, HERO, p.artist, 'detailed face', TPL, p.tail]);
const neg = joinTags([p.neg, p.artist ? '' : 'artist name', ANIMA_NEG, MULTI_NEG]);

function wf(seed = 20261203) {
    return {
        '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: CKPT } },
        '40': { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: 3.0 } },
        '3': { class_type: 'KSampler', inputs: { seed, steps: STEPS, cfg: CFG, sampler_name: SAMPLER, scheduler: SCHED, denoise: 1, model: ['40', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
        '5': { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
        '6': { class_type: 'CLIPTextEncode', inputs: { text: ANIMA_POS + pos, clip: ['4', 1] } },
        '7': { class_type: 'CLIPTextEncode', inputs: { text: neg, clip: ['4', 1] } },
        '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
        '9': { class_type: 'SaveImage', inputs: { filename_prefix: `sty_${TAG}_${PRESET}`, images: ['8', 0] } },
    };
}

async function submit(w) {
    const r = await fetch(BASE + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: w }) });
    const j = await r.json();
    if (!j.prompt_id) throw new Error('提交失败：' + JSON.stringify(j).slice(0, 600));
    return j.prompt_id;
}

async function wait(id, ms = 600000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
        const rec = (await (await fetch(BASE + '/history/' + id)).json())[id];
        if (rec && rec.status) {
            if (rec.status.status_str === 'error') {
                const err = (rec.status.messages || []).find(m => m[0] === 'execution_error');
                throw new Error('执行错误：' + JSON.stringify(err && err[1]).slice(0, 800));
            }
            if (rec.status.status_str === 'success' || rec.status.completed) {
                const files = [];
                for (const o of Object.values(rec.outputs || {})) for (const f of (o.images || [])) files.push(f.filename);
                return files;
            }
        }
        await new Promise(r => setTimeout(r, 1500));
    }
    throw new Error('超时');
}

console.log(`ckpt=${CKPT} preset=${PRESET} steps=${STEPS} cfg=${CFG} sampler=${SAMPLER}/${SCHED}`);
const t0 = Date.now();
const pid = await submit(wf());
const files = await wait(pid);
console.log(`→ ${files.join(', ')}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
console.log('POS:', pos);

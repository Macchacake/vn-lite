// 出图效果自检：直接用新提示词跑一张立绘 + 一张 CG，用来肉眼对比画风。
// 用法：node tools/test-style.mjs [base]
const BASE = (process.argv[2] || 'http://127.0.0.1:8189').replace(/\/+$/, '');

const ANIMA_POS = 'masterpiece, best quality, score_7, very aesthetic, absurdres, newest, ';
const ANIMA_NEG = 'worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts, chromatic aberration, watermark, signature, username, text, logo, white border, letterbox, bad hands, extra fingers, fused fingers, missing fingers';
const STYLE = 'anime style, clean lineart, soft cel shading, hair highlight, detailed eyes, detailed face, delicate facial features, gentle color palette, rim light, romantic lighting';
const MULTI = '2boys, 2girls, multiple boys, multiple girls, duo, two people, extra person, pair, two figures, side by side, side-by-side, clone, mirror image';

const HERO = '1boy, black hair, blue eyes, glasses, suit, necktie, adult, slim, tall';
const PORTRAIT = 'solo focus, single character, only one person, full body, standing, front view, looking at viewer, feet visible';
const FLAT = 'simple background, grey background, flat color, uniform color, no pattern, opaque solid hair, fully opaque clothing';

function wf(prompt, neg, w, h, prefix) {
    return {
        '4': { class_type: 'UNETLoader', inputs: { unet_name: 'anima-base-v1.0.safetensors', weight_dtype: 'default' } },
        '40': { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: 3.0 } },
        '41': { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_06b_base.safetensors', type: 'stable_diffusion', device: 'default' } },
        '42': { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_vae.safetensors' } },
        '3': { class_type: 'KSampler', inputs: { seed: 12345, steps: 30, cfg: 4.5, sampler_name: 'er_sde', scheduler: 'simple', denoise: 1, model: ['40', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
        '5': { class_type: 'EmptyLatentImage', inputs: { width: w, height: h, batch_size: 1 } },
        '6': { class_type: 'CLIPTextEncode', inputs: { text: ANIMA_POS + prompt, clip: ['41', 0] } },
        '7': { class_type: 'CLIPTextEncode', inputs: { text: [neg, ANIMA_NEG].filter(Boolean).join(', '), clip: ['41', 0] } },
        '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['42', 0] } },
        '9': { class_type: 'SaveImage', inputs: { filename_prefix: prefix, images: ['8', 0] } },
    };
}

async function submit(w) {
    const r = await fetch(BASE + '/prompt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: w }),
    });
    const j = await r.json();
    if (!j.prompt_id) throw new Error('提交失败：' + JSON.stringify(j).slice(0, 200));
    return j.prompt_id;
}

async function wait(id, ms = 300000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
        const h = await (await fetch(BASE + '/history/' + id)).json();
        const rec = h[id];
        if (rec && rec.status && (rec.status.status_str === 'success' || rec.status.completed)) {
            const files = [];
            for (const o of Object.values(rec.outputs || {})) for (const f of (o.images || [])) files.push(f.filename);
            return files;
        }
        await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error('超时');
}

const portrait = [PORTRAIT, HERO, 'detailed face', STYLE, FLAT].join(', ');
const cg = ['a man in a suit handing a letter to a woman in a warm living room, afternoon light, cinematic composition, detailed background, anime illustration', STYLE].join(', ');
const cgNeg = [MULTI, 'no humans, scenery'].join(', ');

for (const [label, w] of [
    ['立绘', wf(portrait, MULTI, 832, 1216, 'st_char')],
    ['CG', wf(cg, cgNeg, 1216, 832, 'st_cg')],
]) {
    const id = await submit(w);
    const files = await wait(id);
    console.log(label, '→', files.join(', '));
}
console.log('done');

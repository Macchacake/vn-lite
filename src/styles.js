// ============================================
// styles.js — 画风预设 / 出图尺寸 / 性别标签
// 只靠提示词实现，不依赖 LoRA，装上就能用。
// 标签尽量用 Danbooru 体系（Animagine 系列吃这套）。
// ============================================

export const STYLE_PRESETS = {
    otome: {
        label: '乙女向（女性向恋爱游戏）',
        desc: '干净线条 + 顺滑上色 + 高光，人物清秀、颜色干净（Anima 实测最好看的一档）',
        tail: 'anime style, clean lineart, soft cel shading, hair highlight, detailed eyes, detailed face, delicate facial features, gentle color palette, rim light, romantic lighting',
        neg: 'harsh shadows, gritty, muscular, ugly, deformed, washed out, flat shading, dull colors',
    },
    shoujo: {
        label: '少女漫（网点漫画）',
        desc: '网点、速度线、大眼睛、高对比描边',
        tail: 'shoujo, manga style, screentone, halftone, speed lines, large expressive eyes, thick lineart, high contrast, flower motif, sparkle',
        neg: 'photorealistic, 3d, cgi',
    },
    cel: {
        label: '赛璐璐动画（番剧截图）',
        desc: '平涂 + 清晰描边 + 干净高光，像 TV 动画截图',
        tail: 'anime screencap, cel shading, flat color, clean thick lineart, vibrant colors, sharp shadows, tv anime, official art, detailed eyes',
        neg: 'painterly, sketch, rough lines, blurry',
    },
    webtoon: {
        label: '韩系条漫（网漫）',
        desc: '干净线稿 + 渐变上色，韩式乙女漫常见画法',
        tail: 'webtoon style, manhwa, clean lineart, soft cel shading, gradient shading, glossy hair, tall proportions, romance comic, detailed eyes',
        neg: 'chibi, rough sketch',
    },
    painterly: {
        label: '厚涂（半写实）',
        desc: '笔触厚重、光影戏剧化，偏概念设定图',
        tail: 'painterly, thick brush strokes, semi-realistic, detailed skin, dramatic lighting, rich colors, chiaroscuro, concept art',
        neg: 'flat color, cel shading, chibi',
    },
    watercolor: {
        label: '水彩（轻小说插画）',
        desc: '水彩晕染、纸纹、色调柔和',
        tail: 'watercolor (medium), soft washes, paper texture, light novel illustration, gentle colors, wet on wet, blooming, soft edges',
        neg: 'harsh lines, neon, 3d',
    },
    gothic: {
        label: '暗黑哥特',
        desc: '低饱和、深阴影、血色点缀，适合悬疑/吸血鬼题材',
        tail: 'dark fantasy, gothic, moody lighting, deep shadows, desaturated, crimson accent, ornate, elegant, dramatic, chiaroscuro',
        neg: 'bright pastel, cheerful, chibi',
    },
    retro: {
        label: '复古 90 年代动画',
        desc: '颗粒感、褪色调、老动画质感',
        tail: 'retro artstyle, 1990s (style), film grain, muted colors, vintage anime, soft vignette, retro color palette',
        neg: 'modern digital, glossy, 3d',
    },

    // ---------- 以下 5 档取自 latent.moe「Anima-2.9B-int8-turbo-merged」页
    // 1739 张作品里最热门的画师堆叠组合（按使用频次从高到低）。
    // artist 字段会被插在「人物外观」之后、构图之前 —— 这是 Anima 官方建议的标签顺序：
    // 质量/年份 → 人数 → 角色外观 → 画师 → 构图/描述。
    bm_mix: {
        label: '热门混绘（榜单第一 · game cg 感）',
        desc: '该模型页 1739 张里出现最多的一套：bm94199 + mochirong 主图，yoneyama mai / Kazutake Hazano 压一层，画面像高预算游戏立绘',
        artist: '(@bm94199:1.4), (@mochirong:1.4), (@yoneyama mai:0.6), (@Kazutake Hazano:0.6)',
        tail: 'anima style, game cg, highly detailed anime illustration, cinematic lighting, soft natural lighting, global illumination, ambient occlusion, delicate linework, clean rendering, refined textures, delicate shading, smooth color gradients, refined highlights, detailed skin, film composition, standing, front view',
        neg: 'flat shading, muddy colors, washed out, dull colors, sketch, rough lines, blurry, lowres',
    },
    shale: {
        label: '浓彩厚涂（榜单第二 · 饱和浓郁）',
        desc: 'bm94199 + shal.e + jiaopiupiu 的浓色配方，色彩饱和、笔触厚，适合有张力的剧情场面',
        artist: '(@bm94199:1.35), (@shal.e:1.2), (@jiaopiupiu:1.15), (@gweda:0.6), (@u u zan:0.65)',
        tail: 'rich colors, painterly rendering, thick brush strokes, vivid color palette, dramatic lighting, detailed shading, semi-realistic anime, high contrast, glowing highlights, detailed skin, studio lighting, subject well lit, clear facial features',
        neg: 'flat color, pastel, washed out, dull colors, sketch, underexposed, too dark',
    },
    gacha: {
        label: '商稿立绘（手游卡面）',
        desc: '不靠画师标签、只靠一句话锚定的商业手游卡面风格：赛璐璐 + 柔和渐变 + 干净描边',
        artist: '',
        tail: 'commercial anime gacha game character illustration, cel shading with soft gradients, crisp clean lineart, official art, game character design, polished rendering, vibrant colors, detailed costume, studio quality, detailed eyes',
        neg: 'sketch, rough lines, muddy colors, lowres, amateur',
    },
    huke: {
        label: '厚重光影（huke 系 · 冷调硬光）',
        desc: 'huke + haruyama kazunori，金属反光、强轮廓光、冷色分级，适合战斗/暗黑场景',
        artist: '(@huke:0.75), (@haruyama kazunori:0.56)',
        tail: 'dark fantasy, heavy shadows, metallic sheen, strong rim light, cool color grading, detailed textures, cinematic composition, dramatic atmosphere, subject well lit, clear facial features',
        neg: 'flat lighting, pastel, cheerful, chibi, washed out, underexposed, pitch black',
    },
    softpaint: {
        label: '柔光手绘（版画质感）',
        desc: 'hokori sakuni / ciloranko / ke-ta 一系，低饱和柔和笔触，接近轻小说扉页手绘',
        artist: '(hokori sakuni), (ciloranko), (ke-ta), (houkisei), (kedama milk)',
        tail: 'soft painterly, muted pastel palette, textured brushwork, hand-drawn illustration, soft diffused light, storybook illustration, delicate detail, gentle shading',
        neg: 'neon, oversaturated, glossy 3d, harsh lines, high contrast',
    },
    // 已验证配方：取自 latent.moe 那件《绝区零》双人插画的原始 tag 组合（pinup (style) +
    // poster (medium) + halftone + indian style）。indian style 是这套「粗黑描边 + 硬边平涂」
    // 的核心锚点，去掉它画面立刻变回普通赛璐璐；负向必须压掉柔光/渐变/写实。
    // CFG 用 7：原作的 30 在本地会把画面烧成一片，7 才是这条 tag 组合的甜点。
    flatposter: {
        label: '绝区零机能风（硬边平涂）',
        desc: '逐字复刻 latent.moe 那张《绝区零》双人海报的配方：pinup/poster/halftone/indian style + dpmpp_2m_sde beta + CFG 7',
        artist: '',
        // 原配方是 30 步 / dpmpp_2m_sde + beta / CFG 30；本机 CFG 30 会烧成色块，
        // 实测 7 是本机甜点（12 会冒出多视图拼贴，30 直接崩）。步数保持 30。
        cfg: 7,
        steps: 30,
        sampler: 'dpmpp_2m_sde',
        sched: 'beta',
        tail: 'pinup (style), poster (medium), halftone, indian style, thick outlines, flat color, cel shading, saturated colors, limited color palette',
        // 负向就是原作那段原文（压缩、假截图、玩偶小人、签名水印、错误解剖、以及一串半写实画家名），
        // 一段一段压下来，比堆 "worst quality" 有效得多。末尾补压柔光/多视图/乱码英文。
        neg: 'worst quality, low quality, score_1, score_2, score_3, artist name, This image suffers from low resolution and poor quality, appearing pixelated, blurry, and full of compression or jpeg artifacts. The scene is cluttered with many small figures, heads, or people in the background that look like chibi characters, dolls, or fumo dolls, surrounding the subject with a large collection of plush toys. The artwork looks like a fake anime or game screenshot with noise, errors, and scan lines, resembling something unfinished sketch with a simple, abstract, or monochrome background. The anatomy is incorrect, featuring bad proportions, bad perspective, and ugly, deformed body parts such as bad hands, bad feet, fused or missing fingers, extra limbs, and twisted or flexible deformities. The image contains four fingers, six fingers, four toes, six toes. This image contains many of the artist\'s signatures around the edges, and contains many watermarks, signatures, logos, or censorship bars like mosaics, and has an low-score AI-generated error. Draw by @Alexander Groznov, @Andrew Wyeth, @Boris Vallejo, @Entei Ryu, @Manara Milo, @Marco Turini, @Norman Rockwell, @Paulina Sadowska, @Syd Mead, @Syd Mills, @THORES Shibamoto, @chinese anime style, @renwan., soft shading, gradient shading, airbrush, photorealistic, semi-realistic, 3d, multiple views, sketch, english text',
    },
};

export const DEFAULT_STYLE = 'otome';

export function styleOf(S) {
    const id = (S && S.stylePreset) || DEFAULT_STYLE;
    const p = STYLE_PRESETS[id] || STYLE_PRESETS[DEFAULT_STYLE];
    const custom = S && S.artStyle ? String(S.artStyle).trim() : '';
    return {
        id: STYLE_PRESETS[id] ? id : DEFAULT_STYLE,
        preset: p,
        artist: p.artist || '',
        tail: [p.tail, custom].filter(Boolean).join(', '),
    };
}

// 拼提示词：去重、去空、统一逗号分隔
export function joinTags(list) {
    const seen = new Set();
    const out = [];
    for (const part of list) {
        if (!part) continue;
        for (const raw of String(part).split(',')) {
            const t = raw.trim();
            if (!t) continue;
            const k = t.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(t);
        }
    }
    return out.join(', ');
}

// 只有「会往背景上画东西」的标签才需要从透明底立绘里摘掉。
// 人物上色/线条风格（gradient shading、screentone、glossy hair、film grain…）
// 属于画风，删掉会让脸和衣服变得又平又糙——这是之前立绘丑的主因之一。
export const BG_TAGS = new Set([
    'sparkle', 'floating particles', 'bokeh', 'backlighting', 'romantic atmosphere',
    'lens flare', 'glow', 'halo', 'flower petals', 'cherry blossoms', 'petals',
    'gradient background', 'detailed background', 'scenery', 'light rays', 'sunburst',
    'vignette', 'soft vignette', 'depth of field', 'blurry background', 'flower motif',
]);

export function stripBgTags(tail) {
    return String(tail || '')
        .split(',')
        .map(t => t.trim())
        .filter(t => t && !BG_TAGS.has(t.toLowerCase()))
        .join(', ');
}

// 出图尺寸：Anima 官方建议约 1MP（1024²/896×1152/832×1216），
// 超出太多会糊、太小人物细节不够。
export const SIZE = {
    char: [832, 1216],   // 2:3 竖幅 —— 全身立绘（比 768×1344 更不容易裁脚，脸也更大）
    bg: [1216, 832],     // 3:2 横图
    item: [1024, 1024],  // 1:1 图标
    cg: [1216, 832],
};

// 立绘提示词模板（默认全身）
// 注意：不要写 portrait / close-up / face focus —— 这几个词会把构图拉回头肩像，
// 实测会生成「一张大脸 + 一个全身小人」的怪图。
// 这串是实测过脚不会被裁、人物约占画面高度 85% 的组合。
export const DEFAULT_PORTRAIT_TPL =
    'solo, full body, standing, front view, looking at viewer, feet visible';

export const DEFAULT_ITEM_TPL =
    'game item icon, single object, centered, simple dark background, soft rim light';

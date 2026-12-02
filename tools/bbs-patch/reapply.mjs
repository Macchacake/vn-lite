// 柏宝书更新后，把「每楼生图提示词」补丁重新打上去，然后重新构建。
// 用法：node <vn-lite>/tools/bbs-patch/reapply.mjs [柏宝书目录]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const patches = fs.readdirSync(here).filter(f => f.endsWith('.patch')).sort();
const repo = process.argv[2] || '../../../../ST-BaiBai-Book';

function run(args, opts = {}) {
    console.log('$ git ' + args.join(' '));
    return execFileSync('git', args, { cwd: repo, stdio: 'inherit', ...opts });
}

if (!fs.existsSync(path.join(repo, '.git'))) {
    console.error('找不到柏宝书仓库：' + path.resolve(repo) + '\n用法：node reapply.mjs <柏宝书目录>');
    process.exit(1);
}

console.log('→ 拉取作者最新版');
run(['fetch', 'origin']);
run(['reset', '--hard', 'origin/main']);

console.log('→ 重放补丁（' + patches.length + ' 个）');
try {
    execFileSync('git', ['am', ...patches.map(p => path.join(here, p))], { cwd: repo, stdio: 'inherit' });
} catch (e) {
    console.error('\n补丁冲突了。先 `git am --abort` 回到干净版，再用 `git apply --3way <patch>` 手工合并。');
    process.exit(2);
}

console.log('→ 构建');
execFileSync('pnpm', ['install'], { cwd: repo, stdio: 'inherit', shell: true });
execFileSync('pnpm', ['build'], { cwd: repo, stdio: 'inherit', shell: true });
console.log('完成。记得把 dist 同步到手机（酒馆里点「更新扩展」或本地 git 服务）。');

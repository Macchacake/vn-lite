#!/usr/bin/env python
"""从一体化 checkpoint 里剥出纯扩散权重（UNETLoader 能吃的单文件）。

用法：
  python tools/extract_unet.py <源ckpt.safetensors> <目标unet.safetensors> [key前缀]
默认前缀 model.diffusion_model.会被剥掉，得到 net.* 结构，
与 circlestone-labs/Anima 官方的 anima-base-v1.0.safetensors 完全一致。

全程流式拷贝，不经过 torch，内存占用 < 100MB。
"""
import json
import struct
import sys
import os

SRC = sys.argv[1]
DST = sys.argv[2]
PREFIX = sys.argv[3] if len(sys.argv) > 3 else 'model.diffusion_model.'
CHUNK = 64 * 1024 * 1024


def read_header(path):
    with open(path, 'rb') as f:
        n = struct.unpack('<Q', f.read(8))[0]
        raw = f.read(n)
    return json.loads(raw), n


def main():
    h, hlen = read_header(SRC)
    items = []
    for k, v in h.items():
        if k == '__metadata__':
            continue
        if not k.startswith(PREFIX):
            continue
        items.append((k[len(PREFIX):], v))
    if not items:
        sys.exit('没找到前缀 %r 的权重' % PREFIX)

    # 保持源文件里的顺序（safetensors 要求 data_offsets 递增连续）
    items.sort(key=lambda kv: kv[1]['data_offsets'][0])
    new = {}
    off = 0
    for k, v in items:
        size = v['data_offsets'][1] - v['data_offsets'][0]
        new[k] = {'dtype': v['dtype'], 'shape': v['shape'], 'data_offsets': [off, off + size]}
        off += size
    total = off

    body = json.dumps(new, separators=(',', ':')).encode('utf-8')
    pad = (8 - (len(body) % 8)) % 8
    body += b' ' * pad

    base = 8 + hlen
    tmp = DST + '.part'
    with open(SRC, 'rb') as src, open(tmp, 'wb') as dst:
        dst.write(struct.pack('<Q', len(body)))
        dst.write(body)
        done = 0
        for k, v in items:
            s, e = v['data_offsets']
            src.seek(base + s)
            left = e - s
            while left:
                buf = src.read(min(CHUNK, left))
                if not buf:
                    raise IOError('源文件被截断：%s' % k)
                dst.write(buf)
                left -= len(buf)
                done += len(buf)
            if done % (512 * 1024 * 1024) < CHUNK:
                print('  %.1f / %.1f GB' % (done / 1e9, total / 1e9), flush=True)
    os.replace(tmp, DST)
    print('done: %d tensors, %.2f GB -> %s' % (len(items), total / 1e9, DST))


if __name__ == '__main__':
    main()

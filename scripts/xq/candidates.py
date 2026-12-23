"""Finds positions right after a losing slip in the jamesliuai/xiaozu-xiangqi data set (MIT licence).

Usage: python candidates.py positions-train-00000-of-00004.parquet out.jsonl      (needs pyarrow, numpy)
Each output line: [fen before the slip, the slip, winning reply, [best, second score], legal moves, score before].
"""
import pyarrow.parquet as pq, numpy as np, sys, json
src, out = sys.argv[1], sys.argv[2]
f = pq.ParquetFile(src); n = 0; stats = {}
with open(out, 'w') as o:
    for rg in range(f.num_row_groups):
        t = f.read_row_group(rg, columns=['fen','game_id','ply','moves','scores','played','num_legal_moves'])
        sc = t['scores'].combine_chunks(); off = sc.offsets.to_numpy(); val = sc.values.to_numpy()
        ln = np.diff(off); s1 = np.where(ln > 0, val[np.minimum(off[:-1], len(val)-1)], 0).astype(int)
        s2 = np.where(ln > 1, val[np.minimum(off[:-1]+1, len(val)-1)], -30000).astype(int)
        g = t['game_id'].to_numpy(); p = t['ply'].to_numpy()
        seq = np.zeros(len(g), bool); seq[1:] = (g[1:] == g[:-1]) & (p[1:] == p[:-1]+1)
        before = np.zeros(len(g), int); before[1:] = s1[:-1]       # opponent's view before the slip
        mate = s1 > 29000
        clear = np.where(mate, s2 < 500, (s1 >= 300) & (s2 <= 200) & (s1 - s2 >= 300))
        ok = seq & clear & (ln > 1) & np.where(mate, before > -29000, before > -200) & (p >= 8)
        idx = np.nonzero(ok)[0]
        if not len(idx): continue
        cur = t.take(idx).to_pylist(); prev = t.take(idx-1).to_pylist()
        for a, b in zip(prev, cur):
            o.write(json.dumps([a['fen'], a['played'], b['moves'][0], b['scores'][:2], b['num_legal_moves'], a['scores'][0]])+'\n')
            k = 'mate%d' % ((30000-b['scores'][0]+1)//2) if b['scores'][0] > 29000 else 'win'
            stats[k] = stats.get(k, 0)+1; n += 1
print(src[-40:], n, sorted(stats.items()))

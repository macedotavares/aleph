import json, sys
rows = [json.loads(l) for l in open(sys.argv[1])]
rows = [r for r in rows if r['at'] > '2026-11-08T21:0']
latest = {}
for r in rows:
    key = (r.get('test'), r['size'], r.get('layout'), r.get('renderer'), r.get('picture'))
    latest[key] = r
for k, r in sorted(latest.items(), key=lambda x: (x[0][0] or '', x[0][1])):
    peak = r.get('memoryPeak', {})
    mem = f"tab {peak.get('Tab')} MB, gpu {peak.get('GPU')} MB"
    if r.get('renderer') == 'webgl':
        keys = ['empty', 'none/all', 'none/in', 'lines/all', 'lines/in', 'quads/all', 'quads/in', 'upload', 'upload+lines/all']
        print('webgl', r['size'], r['layout'], ' | '.join(f"{k} {r[k]['median']}/{r[k]['p95']}" for k in keys if k in r), '|', mem)
    elif r.get('renderer') == 'cosmos':
        keys = ['idle', 'lines/all', 'lines/in']
        print('cosmos-draw', r['size'], r['layout'], f"setup {r['setupMs']}", ' | '.join(f"{k} {r[k]['median']}/{r[k]['p95']}" for k in keys if k in r), '|', mem)
    elif r.get('renderer') == 'canvas2d':
        print('canvas', r['size'], r['layout'], ' | '.join(f"{k} {r[k]['median']}/{r[k]['p95']} ({r[k]['frames']})" for k in ['lines/all', 'lines/in'] if k in r))
    elif r.get('layout') in ('cosmos', 'd3', 'fa2') and 'tick' in r:
        print('layout', r['layout'], r['size'], f"ticks {r['ticks']} tick {r['tick']['median']}/{r['tick']['p95']} total {r['totalMs']} first {r.get('firstFrameMs')} ended {r.get('ended', r.get('settled'))} landing {r.get('landing')} long {r.get('windowLongTasks')}/{r.get('windowLongestMs')}", '|', mem)

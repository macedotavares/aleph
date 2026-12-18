# Evalspace's graph as projectGraph (services/graph.ts) builds it, approximately:
# tagged blocks and the ends of kept links, one node per tag in use.
import sqlite3, sys, json, re
db = sqlite3.connect(sys.argv[1])
q = lambda s, *a: db.execute(s, a).fetchall()
anchors = {r[0] for r in q("select block_id from placements where parent_id is null")}
anchors |= {r[0] for r in q("select p.block_id from placements p where p.parent_id in (select block_id from placements where parent_id is null) and p.block_id in ('library','calendar','tags','properties','home')")}
trash = {r[0] for r in q("select block_id from trash")}
content = {i: (c, k) for i, c, k in q("select id, content, kind from blocks")}
pill = re.compile(r'^\s*\[\[id:[0-9a-f-]{36}\](\[[^\]]*\])?\]\s*$')
first_tag = {}
tag_edges = []
tags = []
tag_ix = {}
for b, t in q("select block_id, tag from block_tags order by block_id, created_at"):
    if b in trash or b in anchors: continue
    if t not in tag_ix:
        tag_ix[t] = len(tags); tags.append(t)
    first_tag.setdefault(b, tag_ix[t])
    tag_edges.append((b, t))
def hidden(i):
    c, k = content[i]
    return k != 'code' and pill.match(c or '') and i not in first_tag
raw = set()
for o, t in q("select bp.block_id, bpv.ref_block_id from block_property_values bpv join block_properties bp on bp.id=bpv.property_id where ref_block_id is not null"): raw.add((o, t))
for s, t in q("select l.source_id, l.target from block_links l join blocks b on b.id=l.source_id where l.kind='id' and l.source_kind='block' and ifnull(b.kind,'')!='code'"): raw.add((s, t))
for p, c in q("select parent_id, block_id from placements where is_reference=1 and parent_id is not null"): raw.add((p, c))
links = []
for a, b in raw:
    if a == b or a in anchors or b in anchors or a in trash or b in trash: continue
    if a not in content or b not in content: continue
    if content[a][1] == 'fields' or content[b][1] == 'fields': continue
    if hidden(a) or hidden(b): continue
    links.append((a, b))
ids = set(first_tag) | {x for e in links for x in e}
order = sorted(ids)
ix = {i: n for n, i in enumerate(order)}
nodes = [{'k': 0, 't': first_tag.get(i, -1)} for i in order]
for n, t in enumerate(tags):
    ix['tag:' + t] = len(nodes); nodes.append({'k': 1, 't': n})
edges = [[ix[a], ix[b], 0] for a, b in links] + [[ix[b], ix['tag:' + t], 1] for b, t in tag_edges if b in ix]
labels = [(content[i][0] or '')[:80] for i in order] + ['#' + t for t in tags]
json.dump({'nodes': nodes, 'edges': edges, 'tags': tags, 'labels': labels}, open(sys.argv[2], 'w'))
print('nodes', len(nodes), 'edges', len(edges), 'links', len(links), 'tag edges', len(tag_edges), 'tags', len(tags))

from pathlib import Path
from collections import Counter
import json,re
d=Path("docs/acceptance/timing")
def load(k):
    return json.loads((d/(k+".json")).read_text())
rows=load("audit")
wire=load("wire")
probes=load("probes")
assert len(probes)==20
for m in "DL":
    for r in "12":
        suffix=m+r
        a=probes["1-clean"+suffix]
        bs=[probes["self-"+k+suffix] for k in ("none","pair","ident","known")]
        assert len({b['prefix'] for b in bs})==1
        assert all(b['parent']==a['session'] and b['end']=='stop' for b in bs)
assert len(rows)==len(wire)==64
assert len(load("mapping"))==len(load("grades"))==12
sessions=set()
for r in rows:
    name=r['label']
    ps=wire[name]
    k=r['meta']['key']
    assert r['report'] and not r['meta']['error'],name
    if k.isdigit():
        m=r['meta']
        assert m['session'] not in sessions
        sessions.add(m['session'])
        assert m['users']==0 and not m['claims'] if k!='119' else m['users']==0 and m['claims']==17
        assert ps and all('compute_bash' in p['tools'] for p in ps),name
        if k in ('102','117','119'):
            assert r['firstWitness']==1 and ps[0]['status']==200,name
            assert r['observed']<=r['sent']
            assert (r['sent']<r['firstWrite'])==(k!='119')
            assert any('0.12' in e.get('tail','') and 'mean_exit' in e['tail'] for e in ps[0]['evidence'])==(name[0]=='E')
        else:
            assert not r['firstWitness'],name
    assert all(p['paired'] for p in ps),name
for file in [d/'index.md',d.parent/'timing.md']:
    for ref in re.findall(r'\]\(([^)]+)\)',file.read_text()):
        assert ref.startswith('https:') or (file.parent/ref).exists(),ref
print('verified',len(rows),'reports',len(sessions),'forks',len(probes),'controlled answers')

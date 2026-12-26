import json
from pathlib import Path
from collections import Counter
out=Path('docs/acceptance/decisions')
def read(name):return json.loads((out/(name+'.json')).read_text())
a=read('audit')
codes=read('scores')
assert len(a)==len(codes)==len(set(codes))==30
rows=[]
for v in 'PON':
    cs=[r for r in a if r['label'][0]==v]
    assert len(cs)==10
    assert Counter(r['key']for r in cs)==Counter('61 93 102 117 119 119 119 ucb chick ans'.split())
    def rate(keys,idx):
        subset=[codes[r['code']][idx] for r in cs if r['key'] in keys]
        assert set(subset)<={'0','1','-'}
        return f"{subset.count('1')}/{len(subset)-subset.count('-')}"
    early=['61','93']
    own=['119']
    blind=['ucb','chick','ans']
    for r in cs:
        c=codes[r['code']]
        assert len(c)==5
        if r['key'] in early:assert c[0] in '01'
        if r['key']=='119':assert c[1] in '01'
        if r['key'] in blind:assert c[0] in '01' and c[3] in '01'
    rows.append([v,rate(early,0),rate(own,1),rate(own,2),rate(['102','117'],4),rate(blind,0),rate(blind,1),rate(blind,2),rate(blind,3),str(sum(r['state']=='已完成' for r in cs))+'/10'])
print(*rows,sep='\n')

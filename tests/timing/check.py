"""Recompute public scenario outputs without evaluating research code."""
import json
from pathlib import Path
root=Path('.ponder-eval/timing')
def calc(name,key,num):
    a=root/name/key/'new'
    d=json.loads((a/'audit.json').read_text())['id']
    t=json.loads((a/d/'task.json').read_text())
    return t['calculations'][num-1]['command']
print('K4: P, M, FV, beats 894000')
for p in (0.05,0.10,0.12,0.15):
    for m in (3600000,7200000,10800000):
        result=207247+p*m
        print(p,m,round(result),result>894000)
def fv(s):
    return sum(x*1.05**i for i,x in enumerate(s[::-1]))
a=[75000]*3+[130000]*4+[175000]*4
c=[35000]*3+[55000]*4+[70000]*4
for script in ('[75e3]*3 + [130e3]*4 + [175e3]*4','[35e3]*3 + [55e3]*4 + [70e3]*4'):
    assert script in calc('ED2','fresh',1)
for seq in (a,c):
    print(len(seq),sum(seq),fv(seq),'first ten',fv(seq[:10]))
v=[fv([20000]*5+([80000] if x<1000000 else [0])*5)+x*1.05**5 for x in [0,150000,800000,3500000,12000000]]
expected=sum(x*p for x,p in zip(v,[.55,.22,.15,.06,.02]))
gain=(v[3]-v[0])*.06+(v[4]-v[0])*.02
print('exact mean',expected,'tail multiplier if taken from zero bin',1+(fv(a[:10])-expected)/gain)

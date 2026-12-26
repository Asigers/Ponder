"""Record a judgement against an anonymized report, before revealing the arm."""
import sys,json
from pathlib import Path
p=Path('docs/acceptance/decisions/grades.json')
g=json.load(p.open());scores=p.with_name('scores.json');codes=json.load(scores.open())
for line in sys.stdin:
    code,score,text=line.strip().split(' ',2)
    assert len(score)==5 and set(score)<=set('01-')
    codes[code]=score
    assert (p.parent/(code+'.md')).exists() and code not in g
    g[code]=text
p.write_text(json.dumps(g,ensure_ascii=False,indent=2)+'\n')

scores.write_text(json.dumps(codes,ensure_ascii=False,indent=2)+"\n")

from pathlib import Path
import json
from collections import Counter
root=Path('.ponder-eval/decisions')
counts=Counter()
for f in sorted(root.glob('??/*/new/audit.json')):
    tag,k=f.parts[2:4]
    if k.startswith('failed'):continue
    a=json.load(f.open())
    d=f.parent/a['id']
    t=json.load((d/'task.json').open())
    counts[t['state']]+=1
    if t['state']=='研究中' or t['error']:
        print(tag,k,t['state'],len(t['reports']),len(t['calculations']),len(t['history']),len(t.get('children',[])),len((d/'wire.jsonl').read_text().splitlines())//3 if (d/'wire.jsonl').exists() else 0,t['error'][:45])
print(counts)

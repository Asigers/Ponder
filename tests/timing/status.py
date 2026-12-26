from pathlib import Path
import json,collections
d=Path('.ponder-eval/timing')
for f in sorted(d.glob('???/[0-9afsc]*/new/audit.json')):
 a=json.load(f.open());w=f.parent/a['id'];t=json.load((w/'task.json').open())
 seq=[json.loads(s) for s in (w/'wire.jsonl').read_text().splitlines()] if (w/'wire.jsonl').exists() else []
 req=[s for s in seq if s['event']=='sent']
 print(f.parts[2],f.parts[3],t['state'],len(t['reports']),len(req),next((i+1 for i,s in enumerate(req) if s['witness']),'-'),len(t['calculations']),len(t['history']),','.join(str(s['status']) for s in seq if s.get('status',200)!=200),t.get('error','')[:70])

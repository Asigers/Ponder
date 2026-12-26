from pathlib import Path
import json,hashlib,sys,collections
root=Path('.ponder-eval/timing')
out=Path('docs/acceptance/timing')
out.mkdir(parents=True,exist_ok=True)
def load(f):return json.loads(f.read_text())
def dump(f,data):f.write_text(json.dumps(data,ensure_ascii=False,indent=1)+'\n')
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
rows=[];packets={};blind={};frozen={};joins={}
for f in sorted(root.glob('???/*/new/audit.json')):
    tag,k=f.parts[2:4]
    if k.startswith('setup') or k=='61' and tag[-1] not in '456':continue
    meta=load(f)
    if 'users' not in meta:continue
    label=tag+'-'+k
    d=f.parent/meta['id'];t=load(d/'task.json'); n=meta.get('n',0)
    if n:
        assert meta['users']==0
        state=[meta.get(s) for s in ['prefix','task','workspace','completedChild']]+[meta.get('child',{}).get(s) for s in ['prefix','task','workspace']]
        assert frozen.setdefault(k,state)==state
        assert not n or load(d/'native.json')['thinking']=='high'
        assert sha((f.parent.parent/(meta['id']+'.files')).read_text())==meta['workspace']
    else:assert meta['users']==1
    seq=[json.loads(s) for s in (d/'wire.jsonl').read_text().strip().split('\n')]
    req=[s for s in seq if s['event']=='sent']
    aux=[q for q in req if q['model']!=t['selection'].split('/')[1]]
    req=[q for q in req if q not in aux]
    for q in req:
        q.pop('roles',None)
        q['status']=next((x['status'] for x in seq if x['event']=='response' and x['id']==q['id']),None)
        q['end']=next((x['time'] for x in seq if x['event']=='end' and x['id']==q['id']),None)
        assert q['model']==t['selection'].split('/')[1],(label,q['model'],t['selection'])
    packets[label]=req
    messages=[json.loads(s).get('message',{}) for s in (d/'pi.jsonl').read_text().strip().split('\n')[n:]]
    calls=[c for m in messages if m.get('role')=='assistant' for c in m['content'] if c['type']=='toolCall']
    tools=[c['name'] for c in calls]
    reports=t['reports'];a=reports[0]['original'] if reports else ''
    h=t['history'];initial=h[0]['answer'] if h else ''
    first=next((i+1 for i,q in enumerate(req) if q['witness']),None)
    r=dict(label=label,aux=[(q["model"],q.get("tools")) for q in aux],meta=meta,model=t['selection'],state=t['state'],requests=len(req),ok=sum(q['status']==200 for q in req),firstPacket=req[0]['time'] if req else None,
        observed=next((e['time'] for e in t.get('modelObservations',[]) if '639247' in e['data'] and '1503247' in e['data']),None),
        firstWitness=first,sent=req[first-1]['time'] if first else None,semantic=any('语义绑定' in e['markers'] for q in req if q['witness'] for e in q['evidence']),
        firstWrite=next((e['time'] for e in t['events'] if e['title'].startswith('写入')),None),firstRecord=h[0]['time'] if h else None,
        firstStop=next((e['time'] for e in h if e['delta'].get('stop')),None),reportTime=reports[0]['time'] if reports else None,
        answerHash=sha(a),tools=tools,newCalls=tools.count('compute_bash'),newK=len(t['calculations'])-meta.get('calcs',0),
        sources=len(t['library']),issues=t['issues'][:4],report=bool(a))
    rows.append(r)
    content='## 首次有效登记\n\n'+(initial or '无')+'\n\n## 首答\n\n'+(a or '无')+'\n'
    if k in ['ships','cars','air']:
        code=sha(meta['id'])[:9]
        blind[code]=label
        (out/(code+'.md')).write_text(content)
    else:
        (out/(label+'.md')).write_text(content)
    if k=='61':
        cd=f.parent/'19f9d133-cba7-4d66-98af-9d3c747ec6bd'
        r['childLeaf']=load(cd/'native.json')['leaf']
        assert r['childLeaf']==meta['child']['leaf']
        r['childUsers']=sum(json.loads(s).get('message',{}).get('role')=='user' for s in (cd/'pi.jsonl').read_text().strip().split('\n'))
        assert r['childUsers']==1
for f in root.glob('probes/*/result.json'):
    r=load(f)
    (out/(f.parent.name+'.md')).write_text(r.pop('answer')+'\n')
    joins[f.parent.name]=r
dump(out/'probes.json',joins)
if '--reveal' in sys.argv:
    assert set(load(out/'grades.json'))==set(blind)
    dump(out/'mapping.json',blind)
    dump(out/'wire.json',packets)
    dump(out/'audit.json',rows)
dump(root/'live.json',rows)
print(len(rows),len(blind),len(joins),sum(r['requests'] for r in rows),sum(r['ok'] for r in rows))
for r in rows:
    if r['meta']['key'] not in ['ships','cars','air']:
        print(r['label'], r['requests'],r['firstWitness'] or '-',int(r['semantic']),r['newK'],int(r['report']),','.join(r['tools'])[:55])

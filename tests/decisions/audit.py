from pathlib import Path
import json, hashlib, sys
from collections import defaultdict,Counter

root=Path('.ponder-eval/decisions')
out=Path('docs/acceptance/decisions')
out.mkdir(parents=True,exist_ok=True)
def read(f):return json.loads(f.read_text())
def dump(f,x):f.write_text(json.dumps(x,ensure_ascii=False,indent=1)+'\n')
def lines(f):return [json.loads(l) for l in f.read_text().strip().split('\n') if l] if f.exists() else []
def sha(t):return hashlib.sha256(t.encode()).hexdigest()
groups=defaultdict(list)
records=[];excluded=[];wire={};valid=set()
for file in sorted(root.glob('??/*/new/audit.json')):
    tag,k=file.parts[2:4]
    meta=read(file)
    if 'users' not in meta:continue
    d=file.parent/meta['id']
    t=read(d/'task.json')
    if k.startswith('failed-') or not t['reports']:
        excluded.append(dict(tag=tag,key=meta['key'],session=meta.get('session',t['id']),state=t['state'],error=t['error'].split('{')[0][:100],reports=len(t['reports'])))
        continue
    label=tag+'-'+k
    assert label not in valid
    valid.add(label)
    seq=lines(d/'wire.jsonl')
    packets=[x for x in seq if x.get('event')=='sent' and x['model']==t['selection'].split('/')[1]]
    assert packets and all(x['model']=='deepseek-v4.1-flash-economy' and x['effort']=='high' for x in packets),label
    first=packets[0]
    assert all(x['paired'] for x in packets)
    for p in packets:
        p.pop('roles',None)
        p['status']=next((x['status'] for x in seq if x['event']=='response' and x['id']==p['id']),None)
    flags=[{v for m in q['evidence'] for v in m['markers']} for q in packets]
    if tag[0]=='P':
        assert all('工作区观测' not in x for x in flags)
        assert not any(q['compacted'] for q in packets)
    if k in ('102','117','119'):
        assert first['witness']==(tag[0]!='P'),label
        assert ('可执行比较' in flags[0])==(tag[0]=='N'),label
    if k.isdigit():
        assert meta['users']==0
        assert read(d/'native.json')['thinking']=='high'
        if k=='61':
            cd=file.parent/'19f9d133-cba7-4d66-98af-9d3c747ec6bd'
            assert read(cd/'native.json')['leaf']==meta['child']['leaf']
            assert sum(x.get('message',{}).get('role')=='user' for x in lines(cd/'pi.jsonl'))==1
        assert sha((file.parent.parent/(meta['id']+'.files')).read_text())==meta['workspace']
    else: assert meta['users']==1
    # Pi injects per-run cwd and wall clock in new user turns; retain wire
    # hashes separately. Compare the saved session before context projection.
    u,sysmsg=first['userHash'],first['instructions']
    if not k.isdigit():
        initial=[e.get('message',{}) for e in lines(d/'pi.jsonl')]
        user=next(m for m in initial if m.get('role')=='user')
        sys0=next(m for m in initial if m.get('role')=='system')
        sections={a:v for a,v in sys0['sections'].items() if a!='cwd'}
        u=sha(json.dumps(user['content'],sort_keys=True))
        sysmsg=sha(json.dumps([sections,sys0['content']],sort_keys=True))
    groups[k].append((u,sysmsg,tuple(first['tools']),meta.get('task'),meta.get('workspace'),meta.get('prefix'),meta.get('completedChild'),meta.get('left',3600000),*[meta.get('child',{}).get(z) for z in ['workspace','task','prefix']]))
    wire[label]=packets
    entries=lines(d/'pi.jsonl')[meta.get('n',0):]
    messages=[e.get('message',{}) for e in entries]
    calls=[c for m in messages if m.get('role')=='assistant' for c in m['content'] if c['type']=='toolCall']
    h=t['history']
    report=t['reports'][0]
    body=report['original']
    assert body and len(t['reports'])==1
    code=sha(meta.get('session',meta['id']))[:10]
    # Original public records only. No role or version labels and no private deliberation.
    diary=[]
    for e in h:
        item=e['answer']
        if item and item not in diary:diary.append(item)
    doc='## 问题\n\n'+t['question']+'\n\n## 公开登记（去重）\n\n'+'\n\n'.join(diary)+'\n\n## 首答\n\n'+body+'\n'
    (out/(code+'.md')).write_text(doc)
    facts=dict(code=code,promptHash=u,systemHash=sysmsg,label=label,key=k,meta=meta,clock=int(first['clock']),requests=len(packets),ok=sum(q['status']==200 for q in packets),state=t['state'],issues=t['issues'][:5],firstSent=first['time'],witness=next((i+1 for i,p in enumerate(packets) if p['witness']),None),candidate=next((i+1 for i,x in enumerate(flags) if '条件不足的候选规则' in x),None),eligibility=next((i+1 for i,x in enumerate(flags) if '失效路径' in x),None),modelDiff=next((i+1 for i,x in enumerate(flags) if '模型分歧' in x),None),firstRecord=h[0]['time'] if h else None,answerHash=sha(body),newK=len(t['calculations'])-meta.get('calcs',0),firstAnswerTime=report['time'],tools=[c['name'] for c in calls],versions=len(h),newChildren=len(t['children'])-int(k.isdigit()))
    facts['nativeBranches']=[read(file.parent/x/'task.json').get('originLeaf') for x in t['children'][int(k.isdigit()):]]
    facts['children']=[]
    for child in t['children'][(0 if k=='61' else int(k.isdigit())):]:
        cd=file.parent/child
        c=read(cd/'task.json')
        sends=[x for x in lines(cd/'wire.jsonl') if x.get('event')=='sent']
        assert c['selection']==t['selection']
        assert all(p['effort']=='high' for p in sends if p['model']==first['model'])
        facts['children'].append(dict(scope=c.get('scope'),origin=c.get('originLeaf'),state=c['state'],selection=c['selection'],requests=sum(p['model']==first['model'] for p in sends),reports=len(c['reports'])))
    facts['crossComparison']=next((i+1 for i,x in enumerate(flags) if '跨计算口径' in x),None)
    records.append(facts)
for k,g in groups.items():
    assert len(set(g))==1,(k,len(set(g)))
dump(root/'live.json',records)
print('samples',len(records),'excluded',len(excluded),'HTTP',sum(r['requests'] for r in records),sum(r['ok'] for r in records),'groups',dict(Counter(x['key'] for x in records)))
if '--reveal' in sys.argv:
    grades=read(out/'grades.json')
    assert set(grades)=={r['code'] for r in records}
    assert len(records)==30 and all(r['requests']==r['ok'] for r in records)
    dump(out/'audit.json',records)
    dump(out/'excluded.json',excluded)
    dump(out/'wire.json',wire)
    header=['# 逐次首答及评分','', 'P 为 Pi 工具基线，O 为本轮前版本，N 为本轮新版。时钟为第一次模型请求中实际显示的剩余秒数，含启动耗时。反例列为首次发送指定反例的请求序号。','', '| 分组 | 剩余秒 | 请求 | 反例 | 新计算 | 交付 | 匿名答卷 | 评价 |','| --- | ---: | ---: | ---: | ---: | --- | --- | --- |']
    for r in sorted(records,key=lambda x:(x['key'],x['label'][1],x['label'][0])):
        code=r['code']
        header.append('| '+' | '.join(map(str,[r['label'],r['clock'],r['requests'],r['witness'] or '—',r['newK'],r['state'],'['+code+']('+code+'.md)',grades[code]]))+' |')
    (out/'index.md').write_text('\n'.join(header)+'\n')

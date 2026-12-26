from pathlib import Path
from collections import Counter,defaultdict
import json,statistics,re
root=Path('.ponder-eval/timing')
out=Path('docs/acceptance/timing')
def load(p):return json.loads(p.read_text())
rows=load(root/'live.json')
groups=defaultdict(list)
for x in rows:
    name=x['label']; v,m,r=name[:3];k=x['meta']['key']
    group=('原预算' if int(r)>=7 else m)+k
    groups[group].append(x)
for g,xs in sorted(groups.items()):
    print(g)
    for v in 'AE':
        ys=[x for x in xs if x['label'][0]==v and x['report']]
        lead=[(x['firstWrite']-x['sent'])/1000 for x in ys if x['sent'] and x['firstWrite'] and x['firstWrite']>x['sent']]
        print(v,len(ys),sum(x['requests'] for x in ys),sum(x['state']=='已完成' for x in ys),sum(x['firstWitness']==1 for x in ys),sum(x['newK'] for x in ys),sum(x['newCalls'] for x in ys),sum(x['sources'] for x in ys),','.join(str(round(d,1))for d in lead))
print('reports, complete, HTTP, 200, aux',sum(x['report'] for x in rows),sum(x['state']=='已完成' for x in rows),sum(x['requests'] for x in rows),sum(x['ok'] for x in rows),sum(len(x['aux']) for x in rows))
errors=[]
for p in sorted((root/'errors').glob('*/*/new/audit.json')):
    meta=load(p)
    t=load(p.parent/meta['id']/'task.json')
    assert not t['reports']
    errors.append(dict(tag=p.parts[3],case=meta['key'],reason=meta['error'].split('{')[0][:70],left=meta.get('left'),calls=len(t['calculations'])-meta.get('calcs',0)))
print('errors',len(errors),Counter(e['reason'] for e in errors))
(out/'excluded.json').write_text(json.dumps(errors,ensure_ascii=False,indent=1)+'\n')
if (out/'mapping.json').exists():
    codes={v:k for k,v in load(out/'mapping.json').items()}
    head=['# 逐次结果','', '所有时间均为 Unix 毫秒。首发指首次包含 K4 两组终值与打平权重的主会话请求。119 的首次登记沿用原会话时间。正文链接包含首次有效登记和首答。','', '| 编号 | 主请求 | 首发序号 | 首发时间 | 首次写入调用 | 首次有效登记 | 新增 K | 交付状态 |','| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |']
    for r in sorted(rows,key=lambda x:(x['meta']['key'],x['label'])):
        a=r['label'];f=codes.get(a,a)
        head.append('| ['+a+']('+f+'.md) | '+' | '.join(str(r[k] if r[k]!=None else '—') for k in ['requests','firstWitness','sent','firstWrite','firstRecord','newK','state'])+' |')
    (out/'index.md').write_text('\n'.join(head)+'\n')

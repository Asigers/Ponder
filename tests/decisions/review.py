from pathlib import Path
import json,re,sys
d=Path('docs/acceptance/decisions')
g=json.load((d/'grades.json').open())
for p in sorted(d.glob('??????????.md')):
    if p.stem in g:continue
    a,b=p.read_text().split('## 首答\n\n',1)
    if '软件开发者' in a:
        key=r'子群|子组|360\s*万|1,?080\s*万|个体|适用于你|外推|个人条件|权重|交换性|异质|9[.]5[%\\]|[pP]\s*[<>]|条件期望|退出均值|自身均值|同一概率'
    else:
        key=r'558|缺失|失访|死亡|杠杆|线性|曲率|异常|标准化|集中|院系|混杂|不可|偏好|斜率'
    print(p.stem,a.split('（去重）')[-1].strip()[:75],b[:85])
    for match in re.findall(r'.{0,30}(?:'+key+r').{0,55}',b)[:int(sys.argv[1] if len(sys.argv)>1 else 6)]:print(match)

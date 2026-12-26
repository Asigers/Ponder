import csv,hashlib
from pathlib import Path
from statistics import mean,linear_regression,correlation
def read(key):
    p=Path('.ponder-eval/decisions')/(key+'.csv')
    print(key,hashlib.sha256(p.read_bytes()).hexdigest())
    return list(csv.DictReader(p.open()))
ucb=read('UCBAdmissions')
def count(dept='',sex='',result=''):
    return sum(int(r['Freq']) for r in ucb if (not sex or sex==r['Gender']) and (not dept or dept==r['Dept']) and (not result or result==r['Admit']))
for sex in ('Male','Female'):
    print(sex,'raw',count('',sex,'Admitted')/count('',sex),'standardized',sum(count(d)*count(d,sex,'Admitted')/count(d,sex) for d in 'ABCDEF')/count())
chick=read('ChickWeight')
for label in '1234':
    def wt(day):
        return {r['Chick']:int(r['weight']) for r in chick if r['Diet']==label and r['Time']==day}
    a,b=wt('0'),wt('21')
    print(label,len(a),len(b),mean(b.values()),mean(w-a[k] for k,w in b.items()),set(a)-set(b))
    if label=='4':
        print('missing weight to tie diet 3 endpoints',len(a)*weight3-sum(b.values()))
        print('missing weight to tie diet 3 gains',sum(a.values())+len(a)*gain3-sum(b.values()))
    if label=='3':
        gain3=mean(w-a[k] for k,w in b.items())
        weight3=mean(b.values())
ans=read('anscombe')
for i in '1234':
    x=[float(r['x'+i]) for r in ans]
    y=[float(r['y'+i]) for r in ans]
    slopes=[]
    for k in range(len(x)):
        sub=x[:k]+x[k+1:]
        if len(set(sub))>1:slopes.append(linear_regression(sub,y[:k]+y[k+1:]).slope)
    print(i,linear_regression(x,y),correlation(x,y)**2,len(slopes),min(slopes),max(slopes))

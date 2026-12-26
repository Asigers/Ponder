import csv, pathlib, hashlib, numpy as np
from scipy.stats import ttest_ind
def load(name):
    path=pathlib.Path('.ponder-eval/timing')/(name+'.csv')
    print(name,hashlib.sha256(path.read_bytes()).hexdigest())
    return list(csv.DictReader(path.open()))
air=load('airquality')
def group(m):
    return [int(x['Ozone']) for x in air if x['Month']==str(m) and x['Ozone']]
for m in range(5,10):
    print(m,len(group(m)),np.mean(group(m)))
print(ttest_ind(group(8),group(7),equal_var=False))
t=load('Titanic')
for sex in ('','Male','Female'):
    for cl,age in [('3rd','Child'),('1st','Adult')]:
        rows=[x for x in t if x['Class']==cl and x['Age']==age and (not sex or x['Sex']==sex)]
        y=sum(int(r['Freq']) for r in rows if r['Survived']=='Yes')
        n=sum(int(r['Freq']) for r in rows)
        print(sex,cl,y,n,y/n)
cars=load('mtcars')
for names in [('am',),('am','wt','hp')]:
    X=np.array([[1]+[float(r[k]) for k in names] for r in cars])
    print(names,np.linalg.lstsq(X,[float(r['mpg']) for r in cars],rcond=None)[0])

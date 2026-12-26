import os,time,json,subprocess,concurrent.futures as cf
from pathlib import Path
root=Path('.ponder-eval/decisions')
def run(job):
    v,i,k=job
    folder=root/(v+i)
    folder.mkdir(exist_ok=True)
    env=dict(os.environ,VERSION=v,TRIAL_MODEL='volcengine-coding-plan/deepseek-v4.1-flash-economy',NODE_OPTIONS='--import='+str(Path('tests/decisions/trace.mjs').resolve()))
    for attempt in range(5):
        d=folder/k
        if d.exists():
            a=json.load((d/'new/audit.json').open())
            if not a['error'] or json.load((d/'new'/a['id']/'task.json').open())['reports']:return
            d.rename(folder/('failed-'+k+'-'+str(time.time_ns())))
            time.sleep((1+attempt)*15)
        print(time.strftime('%T'),job,'start',flush=True)
        with (folder/(k+'.log')).open('a') as log:
            subprocess.run(['node','tests/decisions/trial.mjs',str(folder.resolve()),'new',k],env=env,stdout=log,stderr=log,check=True)
        a=json.load((d/'new/audit.json').open())
        print(time.strftime('%T'),job,a['state'],a['error'][:38],flush=True)
        if not a['error']:return
    raise RuntimeError(job)
jobs=[(v,str(i),k) for j,(i,k) in enumerate([(1,'61'),(1,'102'),(1,'93'),(1,'117'),(1,'119'),(2,'119'),(3,'119'),(1,'ucb'),(1,'chick'),(1,'ans')]) for v in ('PON','ONP','NPO')[j%3]]
with cf.ThreadPoolExecutor(6) as pool:list(pool.map(run,jobs))

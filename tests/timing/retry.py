import pathlib,subprocess,os,shutil,json,time,concurrent.futures as cf
root=pathlib.Path('.ponder-eval/timing')
def retry(j):
 tag,k=j
 d=root/tag/k
 for i in range(5):
  if d.exists():
   f=d/'new/audit.json'
   if not f.exists():return
   a=json.load(f.open())
   if 'users' not in a or not a.get('error'):return
   if json.load((f.parent/a['id']/'task.json').open())['reports']:return
   old=root/'errors'/tag/(k+'-'+str(time.time_ns()))
   old.parent.mkdir(parents=True,exist_ok=True)
   shutil.move(d,old)
   shutil.move(d.with_suffix('.log'),old/'failure.log')
   time.sleep(5+15*i)
  env=os.environ.copy()
  if tag[-1] in '789':env['ORIGINAL_TIME']='1'
  print('retry',tag,k,flush=True)
  subprocess.run(['bash','tests/timing/job.sh',*tag,k],env=env,check=True)
if __name__=='__main__':
 jobs=[(v+'D7','93') for v in 'AE']+[(v+'D'+i,'61')for i in '456' for v in 'AE']+[(v+'D7','102')for v in 'AE']+[(v+'D'+i,'119')for i in '789' for v in 'AE']+[(v+'D'+i,k) for i in '123' for k in ('102','117','119','93','fresh') for v in 'AE']+[(v+'L'+i,'102') for i in '123' for v in 'AE']+[(v+'D'+i,k) for i in '12' for k in ('ships','air','cars')for v in 'AE']
 with cf.ThreadPoolExecutor(3) as pool:list(pool.map(retry,jobs))

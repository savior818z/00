"""JUSTISEC 4.5.6. Exact typed scalar search over payloads; array members use /*.
Build from V4.5.5 database. Query clauses are JSON arrays [path, value].
"""
import sqlite3,sys,json,zlib,hashlib,os,shutil,argparse
from collections import defaultdict
from functools import lru_cache

def encode(ids):
 b=bytearray();last=0
 for i in ids:
  n=i-last;last=i
  while n>=128:b.append((n&127)|128);n>>=7
  b.append(n)
 return zlib.compress(b)
def decode(data):
 last=n=shift=0;out=set()
 for b in zlib.decompress(data):
  n|=(b&127)<<shift
  if b&128:shift+=7
  else:last+=n;out.add(last);n=shift=0
 if shift:raise ValueError('truncated posting')
 return out

def walk(x,p=''):
 if isinstance(x,dict):
  for k,v in x.items():yield from walk(v,p+'/'+k.replace('~','~0').replace('/','~1'))
 elif isinstance(x,list):
  for v in x:yield from walk(v,p+'/*')
 else:yield p,json.dumps(x,ensure_ascii=True,separators=(',',':'))
def build(src,dst):
 if os.path.exists(dst):raise FileExistsError(dst)
 shutil.copyfile(src,dst)
 with sqlite3.connect(dst) as c:
  c.execute('PRAGMA foreign_keys=ON');c.executescript('CREATE TABLE value_postings(path TEXT,value TEXT,count INTEGER,data BLOB,PRIMARY KEY(path,value)) WITHOUT ROWID; CREATE INDEX ix_record_block ON records(block);')
  post=defaultdict(list);h=hashlib.sha256();n=0
  for bid,size,sha,b in c.execute('SELECT * FROM blocks ORDER BY id'):
   raw=zlib.decompress(b);assert len(raw)==size and hashlib.sha256(raw).hexdigest()==sha;h.update(raw)
   for rid,off,length in c.execute('SELECT id,offset,length FROM records WHERE block=? ORDER BY id',(bid,)):
    for key in set(walk(json.loads(raw[off:off+length])['record'])):post[key].append(rid)
    n+=1
  assert h.hexdigest()==c.execute("SELECT value FROM metadata WHERE key='source_sha256'").fetchone()[0]
  c.executemany('INSERT INTO value_postings VALUES (?,?,?,?)',((p,v,len(ids),encode(ids)) for (p,v),ids in post.items()))
  c.execute("UPDATE metadata SET value='4.5.6' WHERE key='version'");c.commit()
  for p,v,count,data in c.execute('SELECT * FROM value_postings'):
   assert decode(data)==set(post[p,v]) and count==len(post[p,v])
  report=dict(records=n,value_groups=len(post),memberships=sum(map(len,post.values())),integrity=c.execute('PRAGMA integrity_check').fetchone()[0],foreign_key_violations=len(c.execute('PRAGMA foreign_key_check').fetchall()),source_sha256=h.hexdigest())
  print(json.dumps(report,indent=2))
def query(db,clauses,mode,exclude,limit):
 with sqlite3.connect(db) as c:
  def lookup(clause):
   p,v=clause;r=c.execute('SELECT data FROM value_postings WHERE path=? AND value=?',(p,json.dumps(v,ensure_ascii=True,separators=(',',':')))).fetchone();return decode(r[0]) if r else set()
  sets=[lookup(x) for x in clauses];ids=(set.intersection(*sets) if mode=='and' else set.union(*sets)) if sets else set()
  for x in exclude:ids-=lookup(x)
  @lru_cache(maxsize=4)
  def block(i):return zlib.decompress(c.execute('SELECT data FROM blocks WHERE id=?',(i,)).fetchone()[0])
  for i in sorted(ids)[:limit]:
   b,o,l=c.execute('SELECT block,offset,length FROM records WHERE id=?',(i,)).fetchone();sys.stdout.buffer.write(block(b)[o:o+l])
  print('matches:',len(ids),file=sys.stderr)
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);s=p.add_subparsers(dest='cmd',required=True);b=s.add_parser('build');b.add_argument('source');b.add_argument('output');q=s.add_parser('query');q.add_argument('db');q.add_argument('clauses',nargs='+',type=json.loads);q.add_argument('--mode',choices=['and','or'],default='and');q.add_argument('--exclude',action='append',type=json.loads,default=[]);q.add_argument('--limit',type=int,default=20);a=p.parse_args()
 if a.cmd=='build':build(a.source,a.output)
 else:query(a.db,a.clauses,a.mode,a.exclude,max(0,a.limit))

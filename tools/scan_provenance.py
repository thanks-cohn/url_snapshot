#!/usr/bin/env python3
import argparse, binascii, hashlib, json, os, re, shutil, sys
SCHEMA='url-snapshot-provenance/v1'; SIG=b'\x89PNG\r\n\x1a\n'; PID_RE=re.compile(r'usp1-[0-9a-f]{64}')
def canon(url, iso): return json.dumps({'captured_iso':iso,'schema':SCHEMA,'source_url':url},separators=(',',':'),sort_keys=True).encode()
def pid(url, iso): return 'usp1-'+hashlib.sha256(canon(url,iso)).hexdigest()
def sha(path):
 h=hashlib.sha256();
 with open(path,'rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''): h.update(b)
 return h.hexdigest()
def parse_txt(path):
 try: s=open(path,'r',encoding='utf-8').read(8192)
 except UnicodeDecodeError: return []
 if not s.startswith('URL Snapshot Provenance v1') and 'URL:' not in s[:200]: return []
 d={'kind':'text','path':path};
 for line in s.splitlines()[:20]:
  if line.startswith('Provenance-ID:'): d['provenance_id']=line.split(':',1)[1].strip()
  elif line.startswith('Source-URL:'): d['source_url']=line.split(':',1)[1].strip()
  elif line.startswith('Captured-ISO:'): d['captured_iso']=line.split(':',1)[1].strip()
  elif line.startswith('URL:'): d.setdefault('source_url',line.split(':',1)[1].strip())
  elif line.startswith('Captured ISO:'): d.setdefault('captured_iso',line.split(':',1)[1].strip())
 if 'provenance_id' not in d and d.get('source_url') and d.get('captured_iso'): d['legacy_candidate']=True
 return [d] if d.get('provenance_id') or d.get('legacy_candidate') else []
def chunks(data):
 if not data.startswith(SIG): raise ValueError('bad PNG signature')
 off=8
 while off+12<=len(data):
  ln=int.from_bytes(data[off:off+4],'big'); typ=data[off+4:off+8]; start=off; off+=8
  if off+ln+4>len(data): raise ValueError('bad PNG length')
  payload=data[off:off+ln]; off+=ln; crc=int.from_bytes(data[off:off+4],'big'); off+=4
  if binascii.crc32(typ+payload)&0xffffffff != crc: raise ValueError('bad PNG CRC')
  yield typ,payload,start,off
  if typ==b'IEND': return
 raise ValueError('missing IEND')
def parse_itxt(p):
 parts=p.split(b'\x00',5)
 if len(parts)<6: return None,None
 key=parts[0].decode('latin1'); flag=parts[1]
 if flag!=b'\x00': return key,None
 return key,parts[5].decode('utf-8','replace')
def parse_png(path):
 try: data=open(path,'rb').read()
 except Exception as e: return [{'kind':'png','path':path,'malformed':str(e)}]
 meta={}
 try:
  for typ,p,_,__ in chunks(data):
   if typ==b'iTXt':
    k,v=parse_itxt(p); meta[k]=v
 except Exception as e: return [{'kind':'png','path':path,'malformed':str(e)}]
 if any(k in meta for k in ('provenance_id','source_url','captured_iso')):
  return [{'kind':'png','path':path,'provenance_id':meta.get('provenance_id'),'source_url':meta.get('source_url'),'captured_iso':meta.get('captured_iso'),'page_title':meta.get('page_title')}]
 return []
def parse_jsonp(path):
 try: j=json.load(open(path,'r',encoding='utf-8'))
 except Exception as e: return [{'kind':'manifest','path':path,'malformed':str(e)}]
 if j.get('schema')!=SCHEMA: return []
 d={'kind':'manifest','path':path,'provenance_id':j.get('provenance_id'),'source_url':j.get('source_url') or j.get('source',{}).get('url'),'captured_iso':j.get('captured_iso') or j.get('source',{}).get('captured_iso'),'json':j}
 if 'download' in j and isinstance(j['download'],dict): d['download_sha256']=j['download'].get('sha256')
 return [d]
def parse_xattr(path):
 if not hasattr(os,'getxattr'): return []
 try: p=os.getxattr(path,'user.url_snapshot.provenance_id').decode(); u=os.getxattr(path,'user.source_page_url').decode()
 except OSError: return []
 return [{'kind':'xattr','path':path,'provenance_id':p,'source_url':u}]
def inspect(path):
 low=path.lower(); out=[]
 if low.endswith('.png'): out+=parse_png(path)
 if low.endswith('.txt'): out+=parse_txt(path)
 if low.endswith('.provenance.json'): out+=parse_jsonp(path)
 out+=parse_xattr(path)
 return out
def add(groups,d):
 p=d.get('provenance_id')
 if not p: return
 g=groups.setdefault(p,{'items':[],'urls':set(),'times':set(),'download_hashes':set()}); g['items'].append(d)
 if d.get('source_url'): g['urls'].add(d['source_url'])
 if d.get('captured_iso'): g['times'].add(d['captured_iso'])
 if d.get('download_sha256'): g['download_hashes'].add(d['download_sha256'])
def show_file(path):
 items=inspect(path)
 print(path)
 if not items: print('  no portable provenance found'); return
 for d in items: print(json.dumps(d,indent=2,sort_keys=True,default=str))
def group(paths,hash_media=False):
 groups={}; media=[]
 for root in paths:
  for dp,_,files in os.walk(root):
   for f in files:
    path=os.path.join(dp,f); items=inspect(path)
    if items:
     for it in items: add(groups,it)
    else: media.append(path)
 if hash_media:
  wanted={h:p for p,g in groups.items() for h in g['download_hashes']}
  for m in media:
   try: h=sha(m)
   except OSError: continue
   if h in wanted: groups[wanted[h]]['items'].append({'kind':'downloaded-media','path':m,'sha256':h})
 for p,g in sorted(groups.items()):
  print('\nProvenance ID:',p); print('  source URL:', '; '.join(sorted(g['urls'])) or '(unknown)'); print('  capture time:', '; '.join(sorted(g['times'])) or '(unknown)')
  for kind in ['text','png','manifest','downloaded-media','xattr']:
   vals=[i['path'] for i in g['items'] if i.get('kind')==kind]
   print(f'  {kind}:', ', '.join(vals) if vals else '(missing)')
  if len(g['urls'])>1 or len(g['times'])>1: print('  CONFLICT: contradictory source URL or capture time')
  for i in g['items']:
   if i.get('malformed'): print('  MALFORMED:',i['path'],i['malformed'])
def migrate(txt,png):
 its=parse_txt(txt); d=next((x for x in its if x.get('source_url') and x.get('captured_iso')),None)
 if not d: raise SystemExit('TXT lacks URL and timestamp; explicit pair not migrated')
 p=pid(d['source_url'],d['captured_iso']); base=os.path.splitext(txt)[0]; newtxt=base+'.migrated.txt'; newpng=os.path.splitext(png)[0]+'.migrated.png'
 shutil.copy2(txt,txt+'.bak'); shutil.copy2(png,png+'.bak')
 s=open(txt,'r',encoding='utf-8').read(); title=''
 for line in s.splitlines():
  if line.startswith('Title:'): title=line.split(':',1)[1].strip()
 header=f'URL Snapshot Provenance v1\nProvenance-ID: {p}\nSource-URL: {d["source_url"]}\nTitle: {title}\nCaptured-ISO: {d["captured_iso"]}\n\n'
 open(newtxt,'w',encoding='utf-8').write(header+s)
 data=open(png,'rb').read(); import subprocess, tempfile
 # use small local JS writer via node to avoid duplicate implementation
 js=f"const P=require('./provenance.js'),fs=require('fs');let b=P.embedPngMetadata(fs.readFileSync({png!r}),{{provenance_schema:P.SCHEMA,provenance_id:{p!r},source_url:{d['source_url']!r},page_title:{title!r},captured_iso:{d['captured_iso']!r}}});fs.writeFileSync({newpng!r},b);"
 subprocess.check_call(['node','-e',js],cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
 man=base+'.migrated.provenance.json'; json.dump({'schema':SCHEMA,'provenance_id':p,'source':{'url':d['source_url'],'title':title,'captured_iso':d['captured_iso']},'artifacts':{'text':{'filename':os.path.basename(newtxt),'sha256':sha(newtxt)},'screenshot':{'filename':os.path.basename(newpng),'sha256':sha(newpng)}},'download':None},open(man,'w',encoding='utf-8'),indent=2); print(p); print(newtxt); print(newpng); print(man)
def main():
 ap=argparse.ArgumentParser(); ap.add_argument('--show'); ap.add_argument('--group',nargs='*'); ap.add_argument('--hash-media',action='store_true'); ap.add_argument('--migrate-pair',nargs=2)
 a=ap.parse_args()
 if a.show: show_file(a.show)
 elif a.group is not None: group(a.group,a.hash_media)
 elif a.migrate_pair: migrate(*a.migrate_pair)
 else: ap.print_help()
if __name__=='__main__': main()

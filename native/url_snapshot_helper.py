#!/usr/bin/env python3
import hashlib, json, os, struct, sys, tempfile
SCHEMA='url-snapshot-provenance/v1'

def read_message(stdin=sys.stdin.buffer):
    raw=stdin.read(4)
    if len(raw)!=4: raise ValueError('missing native-message length')
    n=struct.unpack('<I',raw)[0]
    if n>1024*1024: raise ValueError('message too large')
    data=stdin.read(n)
    if len(data)!=n: raise ValueError('truncated native message')
    return json.loads(data.decode('utf-8'))

def write_message(obj, stdout=sys.stdout.buffer):
    data=json.dumps(obj,separators=(',',':')).encode()
    stdout.write(struct.pack('<I',len(data))); stdout.write(data); stdout.flush()

def require_str(m,k):
    v=m.get(k)
    if not isinstance(v,str) or not v: raise ValueError(f'{k} is required')
    return v

def sha256_file(path, chunk_size=1024*1024):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        while True:
            b=f.read(chunk_size)
            if not b: break
            h.update(b)
    return h.hexdigest()

def atomic_json(path,obj):
    d=os.path.dirname(os.path.abspath(path)) or '.'
    fd,tmp=tempfile.mkstemp(prefix=os.path.basename(path)+'.',suffix='.tmp',dir=d,text=True)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f:
            json.dump(obj,f,indent=2,sort_keys=True); f.write('\n'); f.flush(); os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

def write_xattrs(path, source_url, provenance_id):
    if os.name!='posix' or not hasattr(os,'setxattr'): return 'unsupported'
    try:
        os.setxattr(path,'user.source_page_url',source_url.encode())
        os.setxattr(path,'user.url_snapshot.provenance_id',provenance_id.encode())
        return 'written'
    except OSError:
        return 'failed'

def handle(msg):
    path=require_str(msg,'path'); source=require_str(msg,'sourceUrl'); captured=require_str(msg,'capturedIso'); pid=require_str(msg,'provenanceId')
    st=os.stat(path)
    if not os.path.isfile(path): raise ValueError('target must exist and be a regular file')
    digest=sha256_file(path)
    sidecar=path+'.provenance.json'
    body={'schema':SCHEMA,'provenance_id':pid,'source_url':source,'captured_iso':captured,
          'download':{'filename':os.path.basename(path),'sha256':digest},
          'snapshot_artifacts':{'text':msg.get('snapshotText'),'screenshot':msg.get('snapshotPng'),'manifest':msg.get('snapshotManifest')}}
    atomic_json(sidecar,body)
    xs=write_xattrs(path,source,pid)
    return {'ok':True,'sidecar':sidecar,'sha256':digest,'xattrStatus':xs,'regular':st.st_size>=0}

def main():
    try: write_message(handle(read_message()))
    except Exception as e: write_message({'ok':False,'error':str(e)})
if __name__=='__main__': main()

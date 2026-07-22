import json,os,shutil,subprocess,tempfile,unittest,sys
class T(unittest.TestCase):
 def test_migration_requires_explicit_pair(self):
  r=subprocess.run([sys.executable,'tools/scan_provenance.py','--migrate-pair'],capture_output=True,text=True)
  self.assertNotEqual(r.returncode,0)
 def test_scanner_does_not_hash_media_without_flag(self):
  with tempfile.TemporaryDirectory() as d:
   open(os.path.join(d,'media.bin'),'wb').write(b'x'*100000)
   r=subprocess.run([sys.executable,'tools/scan_provenance.py','--group',d],capture_output=True,text=True,check=True)
   self.assertNotIn('downloaded-media',r.stdout)
 def test_detects_contradictions(self):
  with tempfile.TemporaryDirectory() as d:
   pid='usp1-'+'b'*64
   open(os.path.join(d,'a.txt'),'w').write(f'URL Snapshot Provenance v1\nProvenance-ID: {pid}\nSource-URL: https://a\nCaptured-ISO: t\n')
   json.dump({'schema':'url-snapshot-provenance/v1','provenance_id':pid,'source':{'url':'https://b','captured_iso':'t'}},open(os.path.join(d,'b.provenance.json'),'w'))
   r=subprocess.run([sys.executable,'tools/scan_provenance.py','--group',d],capture_output=True,text=True,check=True)
   self.assertIn('CONFLICT',r.stdout)
if __name__=='__main__': unittest.main()

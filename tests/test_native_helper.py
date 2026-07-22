import importlib.util,json,os,struct,subprocess,sys,tempfile,unittest
spec=importlib.util.spec_from_file_location('h','native/url_snapshot_helper.py'); h=importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
class T(unittest.TestCase):
 def test_stream_hash_and_atomic_sidecar_xattr_nonblocking(self):
  with tempfile.TemporaryDirectory() as d:
   p=os.path.join(d,'media.bin'); open(p,'wb').write(b'a'*(2*1024*1024+3))
   old=h.write_xattrs; h.write_xattrs=lambda *a:'failed'
   try: r=h.handle({'path':p,'sourceUrl':'https://e','capturedIso':'2026-07-22T00:00:00.000Z','provenanceId':'usp1-'+'a'*64,'snapshotText':'a.txt','snapshotPng':'a.png','snapshotManifest':'a.provenance.json'})
   finally: h.write_xattrs=old
   self.assertTrue(r['ok']); self.assertEqual(r['xattrStatus'],'failed'); self.assertTrue(os.path.exists(p+'.provenance.json'))
   j=json.load(open(p+'.provenance.json')); self.assertEqual(j['download']['sha256'],h.sha256_file(p))
 def test_native_message_length_prefix(self):
  msg={'path':'x'}; import io
  out=io.BytesIO(); h.write_message({'ok':True},out); data=out.getvalue(); self.assertEqual(struct.unpack('<I',data[:4])[0],len(data)-4)
if __name__=='__main__': unittest.main()

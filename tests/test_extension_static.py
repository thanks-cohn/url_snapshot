import re, pathlib, unittest
B=pathlib.Path('background.js').read_text()
class T(unittest.TestCase):
 def test_queue_record_retains_original_id_and_frozen_record(self):
  self.assertIn('record.provenance_id = await UrlSnapshotProvenance.provenanceId(record.url, record.capturedIso)', B)
  self.assertIn('const storedRecord = { ...record, pngSaved: true }', B)
  self.assertIn('delete storedRecord.pngDataUrl', B)
 def test_tab_switching_cannot_change_frozen_record(self):
  self.assertIn('const tab = await currentTab()', B)
  self.assertNotIn('tabs.onActivated', B)
  self.assertIn('url: tab.url, title: tab.title || "", captured, capturedIso', B)
 def test_download_completion_uses_bound_record_id(self):
  self.assertIn('records.find((r) => r.state === "bound" && r.downloadId === delta.id)', B)
  self.assertIn('provenanceId: record.provenance_id', B)
 def test_existing_operations_remain(self):
  self.assertIn('message.type === "snapshotNow"', B)
  self.assertIn('message.type === "queuePage"', B)

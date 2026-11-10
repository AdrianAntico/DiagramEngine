import unittest,tempfile,copy,inspect
from pathlib import Path
from diagramengine import Diagram,Node,Render,Export,Open,Save,Code,Discover
class ReaderMode(unittest.TestCase):
 def test_reader_presentation_keeps_native_value(self):
  d=Diagram([Node(1,'Supplied value',metadata={'ulp':1.0000000000000002,'zero':'-0'})]);before=copy.deepcopy(d)
  self.assertIn('mode',inspect.signature(Render).parameters);self.assertIn('mode',Discover('Export')['Export'])
  self.assertIn('{mode:"reader"}',str(Render(d,mode='reader')));self.assertEqual(d,before)
  with tempfile.TemporaryDirectory()as folder:
   p=Path(folder);Export(d,p/'reader.html',mode='reader');self.assertIn('{mode:"reader"}',(p/'reader.html').read_text(encoding='utf8'));Save(d,p/'source.json');self.assertEqual(Open(p/'source.json'),d)
  self.assertEqual(d,before)
 def test_invalid_presentation_refuses(self):
  d=Diagram()
  for v in ['read',None,1,{},[]]:
   with self.assertRaises((ValueError,TypeError)):Render(d,mode=v)
  with self.assertRaises(ValueError):Export(d,'reader.json',mode='reader')

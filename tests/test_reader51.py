import unittest,tempfile,copy,inspect
from pathlib import Path
from diagramengine import Diagram,Node,Render,Export,Open,Save,Code,Discover
from importlib.util import find_spec
import os
import pytest
class ReaderMode(unittest.TestCase):
 def test_reader_presentation_keeps_native_value(self):
  d=Diagram([Node(1,'Supplied value',metadata={'ulp':1.0000000000000002,'zero':'-0'})]);before=copy.deepcopy(d)
  self.assertIn('mode',inspect.signature(Render).parameters);self.assertIn('mode',Discover('Export')['Export'])
  self.assertIn('{mode:"reader"}',str(Render(d,mode='reader')));self.assertEqual(d,before)
  with tempfile.TemporaryDirectory()as folder:
   p=Path(folder);Export(d,p/'reader.html',mode='reader');self.assertIn('{mode:"reader"}',(p/'reader.html').read_text(encoding='utf8'));Save(d,p/'source.json');self.assertEqual(Open(p/'source.json'),d)
  self.assertEqual(d,before)
 def test_packed_standalone_retains_native_data(self):
  import base64,json,math,re,zlib
  d=Diagram([Node(1,'Supplied <text>',metadata={'ulp':1.0000000000000002,'zero':-0.0,'notes':'x'*270000})])
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder)/'packed.html'
   Export(d,p,mode='reader')
   html=p.read_text(encoding='utf8')
   payload=re.search(r'<script type="application/octet-stream" data-de-value>([^<]+)</script>',html).group(1)
   decoded=json.loads(zlib.decompress(base64.b64decode(payload)))
   self.assertEqual(decoded,d)
   self.assertEqual(math.copysign(1,decoded['nodes'][0]['metadata']['zero']),-1)
   self.assertIn('application/json',str(Render(d,assets=False)))
 def test_host_assets_have_one_outer_style_script_boundary(self):
  from diagramengine import Assets
  self.assertEqual(str(Assets()).count('</style><script'),1)
 def test_host_fragment_mount_contract(self):
  d=Diagram([Node(1,'Technical diagram')])
  expected=('<script>(()=>{const w=document.currentScript.closest(".diagramengine-embed");'
            'if(!globalThis.DiagramEngineRuntime)throw Error("Load DiagramEngine Assets first");'
            'DiagramEngineRuntime.mount(w.querySelector("[data-de-mount]"),'
            'w.querySelector("[data-de-value]").textContent,{mode:"reader"});})();</script>')
  self.assertIn(expected,str(Render(d,assets=False,mode='reader')))
 def test_invalid_presentation_refuses(self):
  d=Diagram()
  for v in ['read',None,1,{},[]]:
   with self.assertRaises((ValueError,TypeError)):Render(d,mode=v)
  with self.assertRaises(ValueError):Export(d,'reader.json',mode='reader')


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for browser verification")
def test_reader_retirement_cancels_delayed_pan_zoom_end(tmp_path):
    from playwright.sync_api import sync_playwright

    reader = tmp_path / "reader.html"
    Export(Diagram([Node(1, "Supplied value")]), reader, mode="reader")
    with sync_playwright() as playwright, playwright.chromium.launch(
            channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"], headless=True) as browser:
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(reader.as_uri())
        page.wait_for_function("document.querySelector('[data-de-mount]').diagramEngine?.flow?.viewportInitialized")
        applied = page.evaluate("""async () => {
            const root = document.querySelector('[data-de-mount]');
            const handle = root.diagramEngine;
            await handle.flow.setViewport({x: 27, y: 40, zoom: 1.25});
            if (handle.flow.getViewport().zoom !== 1.25) return false;
            handle.Destroy();
            try { handle.Save(); }
            catch (error) { return !root.diagramEngine && /destroyed/.test(error.message); }
            return false;
        }""")
        # React Flow delivers the gesture's end asynchronously.
        page.evaluate("new Promise(resolve => setTimeout(resolve, 200))")
        assert applied
        assert not errors

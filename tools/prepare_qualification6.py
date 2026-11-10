"""Prepare maintained focused fixtures through the installed public package."""
from pathlib import Path
import sys
import diagramengine as de
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'tests'))
from test_layout6 import CompoundLayoutTests
from test_content6 import TechnicalContentTests
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
compound=CompoundLayoutTests().fixture();de.Save(compound,out/'compound-input.json');de.Save(de.Arrange(compound),out/'compound-python.json');de.Export(compound,out/'compound-python.html');de.Export(de.Arrange(compound),out/'compound-arranged-python.html')
technical=de.Arrange(TechnicalContentTests().fixture());de.Save(technical,out/'technical-python.json');de.Export(technical,out/'technical-python.html');de.Export(technical,out/'technical-python.pptx')
print('Prepared installed compound/technical fixtures; no source package injection')

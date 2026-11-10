"""Optional public integration example; requires installed ReportIntelligence."""
from pathlib import Path
import diagramengine as de
from reportintelligence import Application, EngineComponent, Control, Binding, ReportTemplate, ReportDesign

source = de.Diagram([
    de.Node('group','Supplied workflow',NodeParams=de.NodeParams(shape='group',x=0,y=0,width=540,height=310)),
    de.Node('supplied','Supplied records',NodeParams=de.NodeParams(parent='group',x=35,y=70,width=180,height=80),metadata={'ulp':1.0000000000000002}),
    de.Node('review','Review records',NodeParams=de.NodeParams(parent='group',x=300,y=70,width=180,height=80),NodeStyleParams=de.NodeStyleParams(fill='#fff8e8',color='#243444')),
], [de.Edge('same-edge','supplied','review','Declared relationship')],id='same-diagram-id',title='Supplied workflow',EditorParams=de.EditorParams(height=600,inspector=False),metadata={'scope':'Supplied illustrative relationship, not scientific inference'})
app = Application('diagram-integration-5','Two independent native diagrams',template=ReportTemplate(id='documentation',design=ReportDesign(identity='editorial')))
app.section('native','Editable supplied structures','Duplicate native IDs remain independent across report components.')
for name in ['diagram-a','diagram-b']:
    app.add(EngineComponent(name,'diagram',source,'native',name,span=1,height=650))
app.control(Control('caption','Review label','Declared',kind='select',options=['Declared','Revised']))
app.bind(Binding('caption','diagram-a','diagram_label',node='review',prefix='Review: '))
app.save('report-archive-5')
restored = Application.open('report-archive-5')
assert all(de.Open(c.value)==de.Open(source) for c in restored.components)
restored.export('report-python-5')
Path('report-source-5.R').write_text(de.Code(source,'r'),encoding='utf8')

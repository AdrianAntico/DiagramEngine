from diagramengine import *

diagram = Diagram(
  nodes=[Node(
      id='group',
      label='Architecture',
      NodeParams=NodeParams(x=0, y=0, width=670, height=360, shape='group', parent=None, z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={}
    ), Node(
      id=1,
      label='Supplied observations',
      NodeParams=NodeParams(x=30, y=65, width=220, height=90, shape='roundrect', parent='group', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={'ulp': 1.0000000000000002, 'witness': '-0'}
    ), Node(
      id='1',
      label='Validate\nUnicode λ',
      NodeParams=NodeParams(x=380, y=65, width=220, height=90, shape='diamond', parent='group', z_index=0),
      NodeStyleParams=NodeStyleParams(fill='#E7F7F1', color=None, border_color=None, border_width=1.5, border_style='solid', font_size=17, font_family='Arial', font_weight=600, opacity=1, shadow=True),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={}
    ), Node(
      id='nested',
      label='Nested container',
      NodeParams=NodeParams(x=40, y=200, width=560, height=135, shape='group', parent='group', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={}
    ), Node(
      id='out',
      label='Published model',
      NodeParams=NodeParams(x=30, y=40, width=230, height=65, shape='note', parent='nested', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={}
    ), Node(
      id='review',
      label='Review long label: exact supplied data',
      NodeParams=NodeParams(x=760, y=150, width=270, height=120, shape='ellipse', parent=None, z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color='#532C71', border_color=None, border_width=1.5, border_style='solid', font_size=18, font_family='Calibri', font_weight=600, opacity=1, shadow=True),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={}
    )],
  edges=[Edge(
      id='e1',
      source=1,
      target='1',
      label='inspect',
      EdgeParams=EdgeParams(direction='directed', routing='straight', arrowhead='triangle', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='solid', font_size=12, font_family=None, opacity=1),
      metadata={}
    ), Edge(
      id='e2',
      source='1',
      target='out',
      label='transform',
      EdgeParams=EdgeParams(direction='bidirectional', routing='orthogonal', arrowhead='circle', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='dashed', font_size=12, font_family=None, opacity=1),
      metadata={}
    ), Edge(
      id='e3',
      source='out',
      target='review',
      label='review',
      EdgeParams=EdgeParams(direction='directed', routing='curve', arrowhead='arrow', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='solid', font_size=12, font_family=None, opacity=1),
      metadata={}
    )],
  id='pptx-fixture',
  title='DiagramEngine editable architecture',
  ThemeParams=ThemeParams(mode='paper', accent=None, background=None, foreground=None, muted=None, grid_color=None, font_family='Arial'),
  LayoutParams=LayoutParams(algorithm='dagre', direction='LR', gap=40, rank_gap=80, columns=3, snap=True, grid=20),
  EditorParams=EditorParams(editable=True, toolbar=True, inspector=True, minimap=True, height=680),
  InteractionParams=InteractionParams(min_zoom=0.15, max_zoom=3, pan=True, selection=True, connectable=True),
  ViewportParams=ViewportParams(x=0, y=0, zoom=1),
  metadata={}
)

Export(diagram, "editable-architecture.pptx")
Save(diagram, "editable-architecture.json")

from diagramengine import *

diagram = Diagram(
  nodes=[Node(
      id='workspace',
      label='System boundary',
      NodeParams=NodeParams(x=30, y=30, width=750, height=300, shape='group', parent=None, z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True, radius=12),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={}
    ), Node(
      id='n0',
      label='Client',
      NodeParams=NodeParams(x=220, y=0, width=180, height=90, shape='roundrect', parent='workspace', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True, radius=18),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={'supplied': True, 'witness': 1.0000000000000002}
    ), Node(
      id='n1',
      label='API gateway',
      NodeParams=NodeParams(x=440, y=0, width=180, height=90, shape='roundrect', parent='workspace', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True, radius=18),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={'supplied': True, 'witness': 1.0000000000000002}
    ), Node(
      id='n2',
      label='Compute',
      NodeParams=NodeParams(x=0, y=150, width=180, height=90, shape='roundrect', parent='workspace', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True, radius=18),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={'supplied': True, 'witness': 1.0000000000000002}
    ), Node(
      id='n3',
      label='Store',
      NodeParams=NodeParams(x=220, y=150, width=180, height=90, shape='roundrect', parent='workspace', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True, radius=18),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={'supplied': True, 'witness': 1.0000000000000002}
    ), Node(
      id='n4',
      label='Audit',
      NodeParams=NodeParams(x=440, y=150, width=180, height=90, shape='roundrect', parent='workspace', z_index=0),
      NodeStyleParams=NodeStyleParams(fill=None, color=None, border_color=None, border_width=1.5, border_style='solid', font_size=14, font_family=None, font_weight=600, opacity=1, shadow=True, radius=18),
      ImageParams=ImageParams(src='', alt='', fit='contain'),
      ports=[],
      metadata={'supplied': True, 'witness': 1.0000000000000002}
    )],
  edges=[Edge(
      id='e0',
      source='n0',
      target='n1',
      label='',
      EdgeParams=EdgeParams(direction='directed', routing='orthogonal', arrowhead='triangle', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='solid', font_size=12, font_family=None, opacity=1),
      metadata={}
    ), Edge(
      id='e1',
      source='n1',
      target='n2',
      label='',
      EdgeParams=EdgeParams(direction='directed', routing='orthogonal', arrowhead='triangle', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='solid', font_size=12, font_family=None, opacity=1),
      metadata={}
    ), Edge(
      id='e2',
      source='n2',
      target='n3',
      label='',
      EdgeParams=EdgeParams(direction='directed', routing='orthogonal', arrowhead='triangle', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='solid', font_size=12, font_family=None, opacity=1),
      metadata={}
    ), Edge(
      id='e3',
      source='n2',
      target='n4',
      label='',
      EdgeParams=EdgeParams(direction='directed', routing='orthogonal', arrowhead='triangle', arrow_size=8, source_port=None, target_port=None, z_index=0),
      EdgeStyleParams=EdgeStyleParams(color=None, width=2, dash='solid', font_size=12, font_family=None, opacity=1),
      metadata={}
    )],
  id='architecture',
  title='Service architecture',
  ThemeParams=ThemeParams(mode='ink', accent=None, background=None, foreground=None, muted=None, grid_color=None, font_family='Inter,system-ui,sans-serif', node_background=None, selection_color=None),
  LayoutParams=LayoutParams(algorithm='dagre', direction='LR', gap=40, rank_gap=80, columns=3, snap=True, grid=20, fit_groups=True, padding=28, header=40),
  EditorParams=EditorParams(editable=True, toolbar=True, inspector=True, minimap=True, height=680, palette=True, grid_visible=True, guides=True),
  InteractionParams=InteractionParams(min_zoom=0.15, max_zoom=3, pan=True, selection=True, connectable=True),
  ViewportParams=ViewportParams(x=0, y=0, zoom=1),
  metadata={'scope': 'Illustrative supplied relationships; no analytical computation'}
)

Export(diagram, 'architecture.html')
Export(diagram, 'architecture.pptx')

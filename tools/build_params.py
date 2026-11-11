"""Generate explicit host configuration signatures from the maintained schema."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1];schema=json.loads((root/'schema.json').read_text(encoding='utf8'))
py=['"""Typed public configuration generated from schema.json by tools/build_params.py."""','from dataclasses import dataclass','from typing import Literal','']
r=[]
for name,fields in schema['params'].items():
 py+=['@dataclass(frozen=True)','class '+name+':']
 if name=='Port':py+=['    '+repr('Named attachment. Nonempty value_type values must match across an edge. max_connections counts distinct incident edges: None is unlimited, zero blocks this named port. Default node attachments are separate and untyped.')]
 if name=='EdgeParams':py+=['    '+repr('Connector configuration. Waypoints are ordered diagram-coordinate (x, y) pairs. Empty uses automatic routing.')]
 args=[]
 for key,spec in fields.items():
  typ={'number':'float','integer':'int','boolean':'bool','id':'str | int','string':'str','font':'str','image':'str','color':'str','port':'str','points':'tuple[tuple[float, float], ...] | list[list[float] | tuple[float, float]]'}[spec['type']]
  if spec.get('choices'):typ='Literal['+', '.join(repr(x) for x in spec['choices'])+']'
  if spec.get('nullable'):typ+=' | None'
  value=spec.get('default');required=name=='Port' and key=='id'
  py_default='()' if spec['type']=='points' else repr(value)
  py+=['    '+key+': '+typ+('' if required else ' = '+py_default)]
  rv='NULL' if value is None else 'TRUE' if value is True else 'FALSE' if value is False else json.dumps(value)
  if spec['type']=='points':rv='list()'
  args+=[key+('' if required else ' = '+rv)]
 py+=[''];r+=[name+' <- function('+', '.join(args)+') structure(as.list(environment()), class=c("'+name+'","list"))']
(root/'python/diagramengine/params.py').write_text('\n'.join(py)+'\n',encoding='utf8');(root/'R/params.R').write_text('\n'.join(r)+'\n',encoding='utf8')

"""Native editable DrawingML export; no Office installation or Python dependency."""
from functools import lru_cache
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json, math, base64, re
from xml.sax.saxutils import escape, quoteattr

A='http://schemas.openxmlformats.org/drawingml/2006/main'
P='http://schemas.openxmlformats.org/presentationml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
HEADER='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
_BACKWARD_LEAD = 30
def _key(x):return ('s:' if isinstance(x,str) else 'n:')+(x if isinstance(x,str) else str(int(x)))
def _emu(x):return str(round(x*9525))

def _picture_size(data, kind):
    """Read stored pixel dimensions without decoding an untrusted raster."""
    if kind == 'png':
        if data.startswith(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR') and len(data) >= 33:
            w,h = int.from_bytes(data[16:20], 'big'), int.from_bytes(data[20:24], 'big')
            if 0 < w < 2**31 and 0 < h < 2**31:
                return w,h
    elif data.startswith(b'\xff\xd8'):
        pos = 2
        while pos < len(data) and data[pos] == 255:
            while pos < len(data) and data[pos] == 255:
                pos += 1
            if pos >= len(data):
                break
            marker = data[pos]
            pos += 1
            if marker in (0, 0xd9, 0xda):
                break
            if marker == 1 or 0xd0 <= marker <= 0xd7:
                continue
            length = int.from_bytes(data[pos:pos+2], 'big')
            if length < 2 or pos+length > len(data):
                break
            if marker in (0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf):
                if length >= 8:
                    h,w = int.from_bytes(data[pos+3:pos+5], 'big'), int.from_bytes(data[pos+5:pos+7], 'big')
                    if w and h:
                        return w,h
                break
            pos += length
    raise ValueError('DIAGRAMENGINE: PowerPoint image needs readable PNG/JPEG pixel dimensions')

def _picture_placement(data, kind, fit, x, y, width, height):
    iw,ih = _picture_size(data, kind)
    if fit == 'contain':
        scale = min(width/iw, height/ih)
        w,h = iw*scale, ih*scale
        return (x+(width-w)/2, y+(height-h)/2, w,h), ''
    scale = max(width/iw, height/ih)
    crop_x = round((1-width/(iw*scale))*50000)
    crop_y = round((1-height/(ih*scale))*50000)
    attrs = (f' l="{crop_x}" r="{crop_x}"' if crop_x else '') + (f' t="{crop_y}" b="{crop_y}"' if crop_y else '')
    if max(crop_x,crop_y) >= 50000:
        raise ValueError('DIAGRAMENGINE: PowerPoint image crop exceeds native percentage precision')
    return (x,y,width,height), f'<a:srcRect{attrs}/>' if attrs else ''

def _color(c,opacity=1):
    return '<a:srgbClr val="'+c.lstrip('#').upper()+'"><a:alpha val="'+str(round(opacity*100000))+'"/></a:srgbClr>'
def _node_fill(style, fallback):
    opacity=style['opacity']
    if not style['fill_end'] and not style['fill_stops']:
        return _fill(style['fill'] or fallback,opacity*style['fill_opacity'])
    start,end=style['fill_opacity'],style['fill_end_opacity']
    stops=[(0,style['fill'] or fallback,start)]
    if style['fill_middle']:
        stops.append((style['fill_middle_position'],style['fill_middle'],(start+end)/2))
    stops.append((1,style['fill_end'],end))
    if style['fill_stops']:
        stops=style['fill_stops']
    if style['fill_kind']=='radial':
        stops=[(1-offset,color,alpha) for offset,color,alpha in reversed(stops)]
    colors=''.join(f'<a:gs pos="{round(offset*100000)}">'+_color(color,alpha*opacity)+'</a:gs>' for offset,color,alpha in stops)
    geometry=('<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>'
              if style['fill_kind']=='radial' else f'<a:lin ang="{round(style["fill_angle"]%360*60000)}" scaled="1"/>')
    return f'<a:gradFill rotWithShape="1"><a:gsLst>{colors}</a:gsLst>{geometry}</a:gradFill>'

def _effects(style,shadow=False):
    glow=style['glow_color'] or style['halo_color']
    radius=style['glow_radius'] if style['glow_color'] else style['halo_radius']
    effects=''
    if glow and radius:
        effects+='<a:glow rad="'+_emu(radius)+'">'+_color(glow,style['opacity'])+'</a:glow>'
    custom=style.get('shadow_color') and style.get('shadow_radius')
    if custom or (shadow and not effects):
        x,y=(style['shadow_x'],style['shadow_y']) if custom else (0,2)
        direction=round(math.degrees(math.atan2(y,x))%360*60000)%21600000
        effects+=f'<a:outerShdw blurRad="{_emu(style["shadow_radius"] if custom else 4)}" dist="{_emu(math.hypot(x,y))}" dir="{direction}" algn="ctr" rotWithShape="0">'+_color(style['shadow_color'] if custom else '#000000',(.48 if custom else .12)*style['opacity'])+'</a:outerShdw>'
    return '<a:effectLst>'+effects+'</a:effectLst>' if effects else ''

def _stroke(first,last,opacity):
    if not last:
        return _fill(first,opacity)
    return ('<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">'+_color(first,opacity)+
            '</a:gs><a:gs pos="100000">'+_color(last,opacity)+
            '</a:gs></a:gsLst><a:lin ang="2700000" scaled="1"/></a:gradFill>')


def _fill(c,opacity=1):return '<a:solidFill>'+_color(c,opacity)+'</a:solidFill>'
def _font(value):return (value or 'Arial').split(',')[0].strip().strip("'\"")
def _text(label,size,font,color,bold=False,group=False,opacity=1,highlight=None,angle=0,padding=True,
          compartment=None, soft_lines=None):
    backing='' if highlight is None else '<a:highlight>'+_color(highlight,opacity)+'</a:highlight>'
    align='<a:pPr algn="'+('l' if group else 'ctr')+'"'
    align+=('/>' if compartment is None else
            '><a:lnSpc><a:spcPts val="'+str(round(size*105))+'"/></a:lnSpc></a:pPr>')
    face = quoteattr(_font(font))
    props = (f'<a:rPr lang="en-US" sz="{round(size*75)}" b="{int(bold)}">' + _fill(color,opacity) + backing +
             f'<a:latin typeface={face}/><a:ea typeface={face}/><a:cs typeface={face}/></a:rPr>')
    def run(line):
        return '<a:r>'+props+'<a:t xml:space="preserve">'+escape(line)+'</a:t></a:r>'
    groups = [soft_lines] if soft_lines else [(line,) for line in label.split('\n')]
    runs = ''.join('<a:p>'+align+'<a:br/>'.join(map(run,lines))+'<a:endParaRPr lang="en-US"/></a:p>'
                   for lines in groups)
    inset='lIns="76200" rIns="76200" tIns="38100" bIns="38100"' if padding else 'lIns="0" rIns="0" tIns="0" bIns="0"'
    if compartment is not None:
        x,top,bottom=map(_emu,compartment)
        inset=f'lIns="{x}" rIns="{x}" tIns="{top}" bIns="{bottom}"'
        return '<p:txBody><a:bodyPr wrap="none" '+inset+' anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>'+runs+'</p:txBody>'
    return '<p:txBody><a:bodyPr'+(f' rot="{round(angle*60000)}"' if angle else '')+' wrap="square" '+inset+' anchor="'+('t' if group or not padding else 'ctr')+'"><a:normAutofit/></a:bodyPr><a:lstStyle/>'+runs+'</p:txBody>'


def _bpmn_label_frame(node):
    """Place the label relative to the node, preserving authored DI bounds."""
    kind=node["NodeContentParams"]["kind"]
    if not node["label"] or kind not in (
        "bpmn-start","bpmn-end","bpmn-timer-catch","bpmn-gateway",
        "bpmn-parallel-gateway","bpmn-inclusive-gateway",
    ):
        return None
    bpmn=node["metadata"].get("bpmn")
    label=bpmn.get("label") if isinstance(bpmn,dict) else None
    bounds,origin=(label.get("bounds"),label.get("origin")) if isinstance(label,dict) else (None,None)
    inferred_height=node["NodeStyleParams"]["font_size"]*1.4*len(node["label"].split("\n"))
    finite=lambda value:type(value) in (int,float) and math.isfinite(value)
    if isinstance(bounds,dict) and isinstance(origin,dict):
        values=tuple(bounds.get(key) for key in ("x","y","width"))+(origin.get("x"),origin.get("y"))
        if all(map(finite,values)) and values[2]>0:
            x,y,width,ox,oy=values
            height=bounds.get("height")
            if not finite(x-ox) or not finite(y-oy):
                raise ValueError("DIAGRAMENGINE: BPMN label offsets exceed native coordinate range")
            return x-ox,y-oy,width,height if finite(height) and height>0 else inferred_height
    imported=isinstance(bpmn,dict) and isinstance(bpmn.get("diId"),str)
    if not imported and kind!="bpmn-timer-catch":
        return None
    width,height=(node["NodeParams"][key] for key in ("width","height"))
    caption_width=max(width,140)
    used={port["side"] for port in node["ports"]}
    side=next((side for side in ("bottom","top","left","right") if side not in used),"bottom") if imported else "bottom"
    x=-caption_width-5 if side=="left" else width+5 if side=="right" else (width-caption_width)/2
    y=height+5 if side=="bottom" else -inferred_height-5 if side=="top" else (height-inferred_height)/2
    return x,y,caption_width,inferred_height
@lru_cache(maxsize=1)
def _stencil_vertices():
    return json.loads(Path(__file__).with_name("assets").joinpath("pptx/stencils.json").read_text(encoding="utf-8"))


def _polygon_site(vertices, side, offset=.5):
    horizontal = side in ('left','right')
    low = side in ('left','top')
    cross, along = (0,1) if horizontal else (1,0)
    intersections = []
    for a,b in zip(vertices,vertices[1:]+vertices[:1]):
        u,v = a[along],b[along]
        if min(u,v) <= offset <= max(u,v):
            if u == v:
                intersections.extend((a[cross],b[cross]))
            else:
                intersections.append(a[cross]+(b[cross]-a[cross])*(offset-u)/(v-u))
    point = (min if low else max)(intersections) if intersections else (0 if low else 1)
    return (point,offset) if horizontal else (offset,point)


def _sector_path(g):
    start,sweep,inner=(g[k] for k in ('sector_start','sector_sweep','sector_inner'))
    def arc(radius,begin,delta,first):
        count=math.ceil(abs(delta)/90); step=math.radians(delta/count)
        def point(a):
            return (.5+radius*math.cos(a),.5+radius*math.sin(a))
        def pt(x,y):
            return f'<a:pt x="{round(x*100000)}" y="{round(y*100000)}"/>'
        a=math.radians(begin)
        out=[f'<a:{first}>'+pt(*point(a))+f'</a:{first}>']
        for i in range(count):
            a=math.radians(begin)+i*step; b=a+step; k=4/3*math.tan(step/4)*radius
            x,y=point(a); u,v=point(b)
            out.append('<a:cubicBezTo>'+pt(x-k*math.sin(a),y+k*math.cos(a))+
                       pt(u+k*math.sin(b),v-k*math.cos(b))+pt(u,v)+'</a:cubicBezTo>')
        return ''.join(out)
    path=arc(.5,start,sweep,'moveTo')
    if inner>0:
        path+=('<a:close/>' if sweep==360 else '')+arc(inner/2,start+sweep,-sweep,'moveTo' if sweep==360 else 'lnTo')
    elif sweep!=360:
        path+='<a:lnTo><a:pt x="50000" y="50000"/></a:lnTo>'
    return path+'<a:close/>'


def _editable_path(data):
    arity={'M':2,'L':2,'C':6,'Z':0}
    tags={'M':'moveTo','L':'lnTo','C':'cubicBezTo'}
    words=data.split()
    out=[]
    i=0
    while i<len(words):
        command=words[i]; i+=1
        if command=='Z':
            out.append('<a:close/>')
            continue
        tag=tags[command]
        coords=[round(float(v)*100000) for v in words[i:i+arity[command]]]
        points=''.join(f'<a:pt x="{x}" y="{y}"/>' for x,y in zip(coords[::2],coords[1::2]))
        out.append(f'<a:{tag}>{points}</a:{tag}>')
        i+=arity[command]
    return ''.join(out)


def _custom_geometry(vertices, ports, outline, *, geometry_guides=(),
                     text_rect=("l", "t", "r", "b"), normalized=True, detail="", site_at=None):
    sites = []
    guides = [f'<a:gd name="{name}" fmla="{formula}"/>' for name,formula in geometry_guides]
    angles = {'top':16200000,'left':10800000,'bottom':5400000,'right':0}
    if site_at is None:
        def site_at(side, offset=.5):
            return _polygon_site(vertices, side, offset)
    anchors = [(side, *site_at(side)) for side in angles]
    for port in ports:
        side,offset = port['side'],port['offset']
        x,y = site_at(side,offset)
        anchors.append((side,x,y))
    for side,x,y in anchors:
        angle = angles[side]
        i=len(sites)
        guides.extend((f'<a:gd name="cx{i}" fmla="*/ w {round(x*100000)} 100000"/>',
                       f'<a:gd name="cy{i}" fmla="*/ h {round(y*100000)} 100000"/>'))
        sites.append(f'<a:cxn ang="{angle}"><a:pos x="cx{i}" y="cy{i}"/></a:cxn>')
    left, top, right, bottom = text_rect
    path_size = ' w="100000" h="100000"' if normalized else ''
    detail_path = f'<a:path{path_size} fill="none">{detail}</a:path>' if detail else ''
    return ('<a:custGeom><a:avLst/><a:gdLst>'+''.join(guides)+'</a:gdLst><a:ahLst/><a:cxnLst>'+''.join(sites)+
            f'</a:cxnLst><a:rect l="{left}" t="{top}" r="{right}" b="{bottom}"/>'
            f'<a:pathLst><a:path{path_size}>'+outline+'</a:path>'+detail_path+'</a:pathLst></a:custGeom>')


def _polygon_geometry(vertices, sector=None, path=None, ports=()):
    if path or sector:
        return _custom_geometry((), ports, _editable_path(path) if path else _sector_path(sector))
    points = [f'<a:pt x="{round(x*100000)}" y="{round(y*100000)}"/>' for x,y in vertices]
    outline = '<a:moveTo>'+points[0]+'</a:moveTo>'+''.join('<a:lnTo>'+p+'</a:lnTo>' for p in points[1:])+'<a:close/>'
    return _custom_geometry(vertices, ports, outline)


_ROUTE_JOINT_GEOMETRY = (
    '<a:custGeom><a:gdLst><a:gd name="cx" fmla="*/ w 1 2"/><a:gd name="cy" fmla="*/ h 1 2"/></a:gdLst>'
    '<a:cxnLst><a:cxn ang="0"><a:pos x="cx" y="cy"/></a:cxn></a:cxnLst>'
    '<a:pathLst><a:path w="100000" h="100000"><a:moveTo><a:pt x="0" y="0"/></a:moveTo>'
    '<a:lnTo><a:pt x="100000" y="0"/></a:lnTo><a:lnTo><a:pt x="100000" y="100000"/></a:lnTo>'
    '<a:lnTo><a:pt x="0" y="100000"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>'
)


def _roundrect_geometry(adjustment, ports):
    if not adjustment:
        return _polygon_geometry([(0,0),(1,0),(1,1),(0,1)], ports=ports)
    # Match the roundRect preset's shortest-side radius and inscribed text frame.
    # Sites keep the same bounding sides and fractional offsets as the editor.
    guides = (
        ("cornerRadius", f"*/ ss {adjustment} 100000"),
        ("cornerRight", "+- r 0 cornerRadius"),
        ("cornerBottom", "+- b 0 cornerRadius"),
        ("textInset", "*/ cornerRadius 29289 100000"),
        ("textRight", "+- r 0 textInset"),
        ("textBottom", "+- b 0 textInset"),
    )
    outline = '<a:moveTo><a:pt x="l" y="cornerRadius"/></a:moveTo>'
    for angle, next_point in ((10800000,("cornerRight","t")), (16200000,("r","cornerBottom")),
                              (0,("cornerRadius","b")), (5400000,None)):
        outline += f'<a:arcTo wR="cornerRadius" hR="cornerRadius" stAng="{angle}" swAng="5400000"/>'
        if next_point:
            x, y = next_point
            outline += f'<a:lnTo><a:pt x="{x}" y="{y}"/></a:lnTo>'
    return _custom_geometry((), ports, outline+'<a:close/>', geometry_guides=guides,
                            text_rect=("textInset", "textInset", "textRight", "textBottom"), normalized=False)


def _database_geometry(ports):
    # The browser cylinder uses a cap depth proportional to its height and
    # puts connection sites on its bounds, including fractional offsets.
    outline = _editable_path("M 0 .18 C 0 -.06 1 -.06 1 .18 L 1 .82 C 1 1.06 0 1.06 0 .82 Z")
    rim = _editable_path("M 0 .18 C 0 .42 1 .42 1 .18")
    return _custom_geometry((), ports, outline, detail=rim)


def _ellipse_site(side, offset=.5):
    cross = .5 + (-1 if side in ('left', 'top') else 1)*math.sqrt(offset*(1-offset))
    return (cross, offset) if side in ('left', 'right') else (offset, cross)


def _ellipse_geometry(ports):
    guides = (("textLeft", "*/ w 14645 100000"), ("textRight", "+- r 0 textLeft"),
              ("textTop", "*/ h 14645 100000"), ("textBottom", "+- b 0 textTop"))
    outline = ('<a:moveTo><a:pt x="l" y="vc"/></a:moveTo>'
               '<a:arcTo wR="wd2" hR="hd2" stAng="10800000" swAng="10800000"/>'
               '<a:arcTo wR="wd2" hR="hd2" stAng="0" swAng="10800000"/><a:close/>')
    return _custom_geometry((), ports, outline, geometry_guides=guides,
                            text_rect=("textLeft", "textTop", "textRight", "textBottom"),
                            normalized=False, site_at=_ellipse_site)


@lru_cache(maxsize=1)
def _compact_arial_advances():
    from . import _SCHEMA
    return {character: advance for characters, advance in _SCHEMA["compactCardArial"]
            for character in characters}


def _office_path_lines(label, size, font, width, height):
    if (_font(font).lower() not in ('arial', 'inter', 'aptos', 'calibri', 'segoe ui') or
            not 12 <= len(label) <= 220 or
            not re.fullmatch(r'[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+){2,}', label) or
            height < size * 2.7):
        return None
    advances = _compact_arial_advances()
    widths = [advances.get(glyph, math.inf) * size for glyph in label]
    total = sum(widths)
    if not math.isfinite(total) or total <= width * 1.10:
        return None
    left, choices = 0, []
    for i, width_px in enumerate(widths, 1):
        left += width_px
        if label[i - 1] == '/' and max(left, total - left) <= width:
            choices.append((max(left, total - left), i))
    if not choices:
        return None
    _, index = min(choices)
    return label[:index], label[index:]


def _compact_compartments(n, values, scale):
    style, geometry = n["NodeStyleParams"], n["NodeParams"]
    if (style["font_family"] or "").strip().lower() != "arial" or len(values) < 2:
        return None
    size = style["font_size"]
    step, border = size * 1.4, style["border_width"]
    lines = [text.split("\n") for _, text in values]
    if round(size * scale * 75) < 100:
        return None
    amount = sum(map(len, lines)) * step + (len(values) - 1) * border
    pad = min(8, (geometry["height"] - amount) / (2 * len(values)))
    if pad < 1:
        return None
    advances = _compact_arial_advances()
    widest = max(sum(advances.get(character, math.inf) for character in line) * size
                 for rows in lines for line in rows)
    minimum_inset = max(1, border)
    available_inset = (geometry["width"] - widest) / 2
    if available_inset < minimum_inset:
        return None
    x = max(minimum_inset, min(8, available_inset))
    parts, y = [], 0
    for i, ((role, text), rows) in enumerate(zip(values, lines)):
        divider = border if i else 0
        height = len(rows) * step + 2 * pad + divider
        parts.append((role, text, y, height, (x, pad + divider, pad)))
        y += height
    return parts


def _sections(n, scale=1):
    from . import _content_header
    c=n['NodeContentParams'];size=n['NodeStyleParams']['font_size']
    if c['kind'] not in ('uml-class','uml-component','erd-entity','service','bpmn-task'):return []
    values=[('header',_content_header(c,n['label']))]+[(k,c[k]) for k in ('details','footer') if c[k]]
    result=[];y=0
    for role,text in values:
        lines=sum(max(1,math.ceil(len(line)*size*.65/(n['NodeParams']['width']-24))) for line in text.split('\n'))
        height=max(40 if role=='header' else 0,lines*size*1.4+16)
        result.append((role,text,y,height,None));y+=height
    # The general estimate can reserve extra rows for narrow Arial text.
    if y > n['NodeParams']['height'] + .01:
        return _compact_compartments(n, values, scale) or result
    return result

def _nv(tag,id,name,descr=''):
    subtype='Cxn' if tag=='cxnSp' else 'Grp' if tag=='grpSp' else ''
    return '<p:nv'+subtype+'SpPr><p:cNvPr id="'+str(id)+'" name='+quoteattr(name)+' descr='+quoteattr(descr)+'/><p:cNv'+subtype+'SpPr/><p:nvPr/></p:nv'+subtype+'SpPr>'
def _xfrm(x,y,w,h,extra=''):
    return '<a:xfrm'+extra+'><a:off x="'+_emu(x)+'" y="'+_emu(y)+'"/><a:ext cx="'+_emu(w)+'" cy="'+_emu(h)+'"/></a:xfrm>'

def _neg_zero(value):
    if isinstance(value,float) and value==0 and math.copysign(1,value)<0:return True
    if isinstance(value,dict):return any(_neg_zero(v) for v in value.values())
    if isinstance(value,list):return any(_neg_zero(v) for v in value)
    return False
def _json_signed(value):
    if value is None:return 'null'
    if value is True:return 'true'
    if value is False:return 'false'
    if isinstance(value,str):return json.dumps(value,ensure_ascii=True)
    if isinstance(value,float):
        if not math.isfinite(value):raise ValueError('DIAGRAMENGINE: nonfinite PowerPoint metadata')
        if value==0 and math.copysign(1,value)<0:return '-0.0'
        return json.dumps(value)
    if isinstance(value,int):return str(value)
    if isinstance(value,list):return '['+', '.join(_json_signed(v) for v in value)+']'
    if isinstance(value,dict):return '{'+', '.join(json.dumps(k,ensure_ascii=True)+': '+_json_signed(v) for k,v in value.items())+'}'
    raise TypeError(type(value))
def _json(value):
    raw=json.dumps(value,ensure_ascii=True,allow_nan=False)
    if not _neg_zero(value):return raw
    return _json_signed(value)

def _office_elbow(start, end, source_box, target_box, obstacles):
    """Find an attached Office preset whose segments stay outside the cards."""
    axis = int(start[2] in (0, 2))
    cross = 1 - axis
    a, b = (start[axis], start[cross]), (end[axis], end[cross])
    dx, dy = b[0] - a[0], b[1] - a[1]
    if abs(dx) < .01 or abs(dy) < .01:
        return None
    source_sign = 1 if start[2] in (2, 3) else -1
    target_sign = 1 if end[2] in (2, 3) else -1
    perpendicular = (end[2] in (0, 2)) != bool(axis)
    backward = not perpendicular and source_sign != target_sign and dx * source_sign < 0

    def clear(p, q, leaving=False, arriving=False):
        if p == q:
            return False
        horizontal = p[1] == q[1]
        along = 0 if horizontal else 1
        lo, hi = sorted((p[along], q[along]))
        fixed = p[1 - along]

        def hits(box):
            left, right, top, bottom = box if horizontal else (box[2], box[3], box[0], box[1])
            return top < fixed < bottom and left < hi and right > lo

        return ((leaving or not hits(source_box)) and (arriving or not hits(target_box)) and
                not any(hits(box) for box in obstacles))

    nominal = (a[0] + b[0]) / 2
    if backward:
        if abs(dy) < 1:
            return None  # Preserve the separate near-level connector path.
        lead_a, lead_b = a[0] + source_sign * _BACKWARD_LEAD, b[0] + target_sign * _BACKWARD_LEAD
        midpoint = (a[1] + b[1]) / 2
        default = (a, (lead_a, a[1]), (lead_a, midpoint), (lead_b, midpoint), (lead_b, b[1]), b)
        if all(clear(p, q, i == 0, i == 4) for i, (p, q) in enumerate(zip(default, default[1:]))):
            return None
    elif not perpendicular and source_sign != target_sign and all(
            clear(p, q, i == 0, i == 2)
            for i, (p, q) in enumerate(zip((a, (nominal, a[1]), (nominal, b[1])),
                                           ((nominal, a[1]), (nominal, b[1]), b)))):
        return None  # Keep a clear ordinary three-leg route.

    def boundary_values(dimension):
        first = 2 * dimension
        return {edge for box in (*obstacles, source_box, target_box)
                for edge in (box[first] - .5, box[first + 1] + .5)}

    lead = 14

    def terminals(origin, direction, dimension):
        offset = origin[dimension] + direction * lead
        return sorted((point for point in (boundary_values(dimension) | {offset, nominal if dimension == 0 else (a[1] + b[1]) / 2})
                       if (point - origin[dimension]) * direction >= lead),
                      key=lambda value: (abs(value - origin[dimension]), value))[:16]

    starts = [u for u in terminals(a, source_sign, 0) if clear(a, (u, a[1]), leaving=True)]
    if perpendicular:
        ends = [v for v in terminals(b, target_sign, 1) if clear((b[0], v), b, arriving=True)]
    else:
        ends = [t for t in terminals(b, target_sign, 0) if clear((t, b[1]), b, arriving=True)]
    best = None

    def consider(points, guides):
        nonlocal best
        if any(abs(value) > 2147483647 for value in guides):
            return
        lengths = [abs(p[0] - q[0]) + abs(p[1] - q[1]) for p, q in zip(points, points[1:])]
        length = sum(lengths)
        if best is not None and length >= best[0]:
            return
        midpoint = length / 2
        for p, q, segment in zip(points, points[1:], lengths):
            if midpoint <= segment:
                ratio = midpoint / segment
                center = (p[0] + ratio * (q[0] - p[0]), p[1] + ratio * (q[1] - p[1]))
                break
            midpoint -= segment
        orient = (lambda pt: (pt[1], pt[0])) if axis else (lambda pt: pt)
        best = (length, (f'bentConnector{len(lengths)}', guides, tuple(map(orient, points)), orient(center)))

    if perpendicular:
        corner = (b[0], a[1])
        if (dx * source_sign > 0 and -dy * target_sign > 0 and
                clear(a, corner, leaving=True) and clear(corner, b, arriving=True)):
            consider((a, corner, b), ())
        else:
            for u in starts:
                for v in ends:
                    p, q, r = (u, a[1]), (u, v), (b[0], v)
                    if clear(p, q) and clear(q, r):
                        consider((a, p, q, r, b), ((u - a[0]) / dx * 100000, (v - a[1]) / dy * 100000))
    else:
        for u in starts:
            if ((u - b[0]) * target_sign >= lead and
                    clear((u, a[1]), (u, b[1])) and clear((u, b[1]), b, arriving=True)):
                consider((a, (u, a[1]), (u, b[1]), b), ((u - a[0]) / dx * 100000,))
        if best is None:
            middle = (a[1] + b[1]) / 2
            rails = boundary_values(1) | {middle, a[1] - lead, a[1] + lead, b[1] - lead, b[1] + lead}
            for v in sorted(rails, key=lambda value: (abs(value - middle), value))[:24]:
                reachable = [u for u in starts if clear((u, a[1]), (u, v))]
                returning = [t for t in ends if clear((t, v), (t, b[1]))]
                for u in reachable:
                    for t in returning:
                        if clear((u, v), (t, v)):
                            consider((a, (u, a[1]), (u, v), (t, v), (t, b[1]), b),
                                     ((u - a[0]) / dx * 100000, (v - a[1]) / dy * 100000,
                                      (t - a[0]) / dx * 100000))
    return best[1] if best is not None else None


def drawing(d,*,scale=1,id_base=1,naming='legacy',component_id=None,enforce_limit=True,stop_before_shapes=False,
            _search_elbows=True):
    """Return spTree children, the object map and media for one diagram.

    scale 1, id_base 1 and legacy names are the qualified Export drawing.
    """
    base_text=globals()['_text']
    def _emu(x):
        return str(round(x*9525 if scale==1 else x*scale*9525))
    def _xfrm(x,y,w,h,extra=''):
        return '<a:xfrm'+extra+'><a:off x="'+_emu(x)+'" y="'+_emu(y)+'"/><a:ext cx="'+_emu(w)+'" cy="'+_emu(h)+'"/></a:xfrm>'
    def _text(label,size,font,color,bold=False,group=False,opacity=1,highlight=None,angle=0,padding=True,
              compartment=None,soft_lines=None):
        if scale==1:return base_text(label,size,font,color,bold,group,opacity,highlight=highlight,angle=angle,padding=padding,compartment=compartment,soft_lines=soft_lines)
        shown=size*scale
        if round(shown*75)<100:
            shown=100/75
            while round(shown*75)<100:shown+=1e-6
        inset=tuple(value*scale for value in compartment) if compartment is not None else None
        return base_text(label,shown,font,color,bold,group,opacity,highlight=highlight,angle=angle,padding=padding,compartment=inset,soft_lines=soft_lines)
    def nm(kind,ident=None,role=None):
        if naming=='legacy':
            if kind=='content':return 'DE '+role+' '+_key(ident)
            if kind=='divider':return 'DE compartment divider '+role+' '+_key(ident)
            prefix = {'node':'DE node ','group':'DE group ','edge':'DE edge ','edge-label':'DE edge label ',
                      'edge-part':'DE route segment ','edge-joint':'DE route joint ',
                      'image':'DE image ','image-label':'DE image label ','node-label':'DE BPMN label '}[kind]
            return prefix+_key(ident)
        cid=d['id'] if component_id is None else component_id
        base='DiagramEngine:'+str(cid)+':'
        if kind=='content':return base+'node-content:'+role+':'+_key(ident)
        if kind=='divider':return base+'divider:'+role+':'+_key(ident)
        return base+kind+':'+_key(ident)
    if any(re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]',v) for v in [d['title'],*[n['label'] for n in d['nodes']],*[n['ImageParams']['alt'] for n in d['nodes']],*[n['NodeContentParams'][k] for n in d['nodes'] for k in ('details','footer','stereotype')],*[e['label'] for e in d['edges']]]):
        raise ValueError('DIAGRAMENGINE: PowerPoint labels must contain XML-compatible text')
    t=d['ThemeParams'];ink=t['mode']=='ink'
    from . import _SCHEMA
    preset=_SCHEMA['visualThemes'].get(t['mode'],{})
    theme={'accent':t['accent'] or preset.get('accent') or ('#67d9dc' if ink else '#087f8c'),'background':t['background'] or preset.get('background') or ('#10212c' if ink else '#f4f7fb'),'foreground':t['foreground'] or preset.get('foreground') or ('#e8f1f7' if ink else '#203448'),'node':t.get('node_background') or preset.get('node') or ('#193441' if ink else '#ffffff'),'font':t['font_family']}
    nodes={_key(n['id']):n for n in d['nodes']};world={}
    stencils = _stencil_vertices()
    custom_shapes = {"rectangle", "roundrect", "ellipse", "polygon", "database", *stencils}
    # Keep the four cardinals and append fractional sites in declared port order.
    custom_ports = {key:[p for p in n['ports'] if p['offset']!=.5] for key,n in nodes.items()
                    if n['NodeParams']['shape'] in custom_shapes and n['ports']}
    def position(n):
        k=_key(n['id'])
        if k not in world:
            g=n['NodeParams'];p=position(nodes[_key(g['parent'])]) if g['parent'] is not None else (0,0)
            world[k]=(g['x']+p[0],g['y']+p[1])
        return world[k]
    for n in d['nodes']:position(n)
    bpmn_labels={k:frame for k,n in nodes.items() if (frame:=_bpmn_label_frame(n)) is not None}
    ids={k:i+id_base+1 for i,k in enumerate(nodes)};counter=len(ids)+id_base+1;mapping=[];media={}
    def nextid():
        nonlocal counter
        value=counter;counter+=1;return value
    def shape(n,x,y,id,group=False):
        g=n['NodeParams'];s=dict(n['NodeStyleParams']);s['border_width']*=3 if n['NodeContentParams']['kind']=='bpmn-end' else 1;name=nm('node',n['id'])
        geom={'roundrect':'roundRect','rectangle':'rect','ellipse':'ellipse','diamond':'diamond','document':'flowChartDocument','database':'can','terminator':'flowChartTerminator','input-output':'flowChartInputOutput','subprocess':'flowChartPredefinedProcess','internal-storage':'flowChartInternalStorage','preparation':'flowChartPreparation','off-page':'flowChartOffpageConnector','cloud':'cloud','manual-input':'flowChartManualInput','manual-operation':'flowChartManualOperation','note':'foldedCorner','group':'rect','image':'rect','polygon':'rect','sector':'rect','path':'rect'}[g['shape']]
        adjustment=round(min(.5,s['radius']/min(g['width'],g['height']))*100000) if g['shape']=='roundrect' else None
        adjust=f'<a:avLst><a:gd name="adj" fmla="val {adjustment}"/></a:avLst>' if adjustment is not None else '<a:avLst/>'
        ports = custom_ports.get(_key(n['id']),())
        geometry=_polygon_geometry(g['vertices'],ports=ports) if g['shape']=='polygon' else _polygon_geometry([],g) if g['shape']=='sector' else _polygon_geometry([],path=g['path']) if g['shape']=='path' else '<a:prstGeom prst="'+geom+'">'+adjust+'</a:prstGeom>'
        if ports and g['shape'] in stencils:
            geometry = _polygon_geometry(stencils[g['shape']], ports=ports)
        elif ports and g['shape']=='rectangle':
            geometry = _polygon_geometry([(0,0),(1,0),(1,1),(0,1)], ports=ports)
        elif ports and g['shape']=='roundrect':
            geometry = _roundrect_geometry(adjustment, ports)
        elif ports and g['shape']=='database':
            geometry = _database_geometry(ports)
        elif ports and g['shape']=='ellipse':
            geometry = _ellipse_geometry(ports)
        border='<a:ln><a:noFill/></a:ln>' if s['border_width']==0 else '<a:ln w="'+_emu(s['border_width'])+'">'+_stroke(s['border_color'] or theme['accent'],s['stroke_end'],s['opacity'])+'<a:prstDash val="'+{'solid':'solid','dashed':'dash','dotted':'dot'}[s['border_style']]+'"/></a:ln>'
        props=_xfrm(x,y,g['width'],g['height'])+geometry+_node_fill(s,theme['node'])+border
        props+=_effects(s,s['shadow'])
        src=n['ImageParams']['src']
        backing=(s['fill'] or theme['node']) if src and g['shape']=='image' else None
        external=bpmn_labels.get(_key(n['id']))
        label='' if external else n['label']
        marker={'bpmn-parallel-gateway':'+','bpmn-inclusive-gateway':'\u25cb','bpmn-timer-catch':'\u25f7'}.get(n['NodeContentParams']['kind'])
        bpmn=n['metadata'].get('bpmn')
        if n['NodeContentParams']['kind']=='bpmn-gateway' and isinstance(bpmn,dict):
            visible=bpmn.get('isMarkerVisible')
            if visible=='true' or isinstance(bpmn.get('diId'),str) and visible!='false':
                marker='\u00d7'
        if marker:
            label=marker+('\n'+label if label else '')
        font = s['font_family'] or theme['font']
        soft_lines = None
        if g['shape'] in ('rectangle', 'roundrect') and n['NodeContentParams']['kind']=='plain' and not s['label_angle'] and not src:
            corner = min(s['radius'], g['width']/2, g['height']/2) * .58578 if g['shape']=='roundrect' else 0
            size = max(s['font_size'], 100/(scale*75))
            soft_lines = _office_path_lines(label, size, font, g['width']-16/scale-corner, g['height']-8/scale-corner)
        text=_text(label,s['font_size'],font,s['color'] or theme['foreground'],s['font_weight']>=600,group,s['opacity'],highlight=backing,angle=0 if group or src else s['label_angle'],soft_lines=soft_lines)
        result='<p:sp>'+_nv('sp',id,name,json.dumps(n['id'],ensure_ascii=True))+'<p:spPr>'+props+'</p:spPr>'+text+'</p:sp>'
        if external:
            lx,ly,lw,lh=external
            labelid=nextid()
            mapping.append({'kind':'node-label','id':n['id'],'object':labelid})
            result+='<p:sp>'+_nv('sp',labelid,nm('node-label',n['id']))+'<p:spPr>'+_xfrm(x+lx,y+ly,lw,lh)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>'+_text(n['label'],s['font_size'],s['font_family'] or theme['font'],s['color'] or theme['foreground'],s['font_weight']>=600,opacity=s['opacity'],padding=False)+'</p:sp>'
        sections=_sections(n, scale)
        if sections:
            if sum(v[3] for v in sections)>g['height']+.01:raise ValueError('DIAGRAMENGINE: Technical compartments exceed node height; enlarge node or use browser Fit labels before PowerPoint export')
            result=result.replace(text,'',1)
            for role,body,top,height,inset in sections:
                contentid=nextid();mapping.append({'kind':'node-content','id':n['id'],'role':role,'object':contentid})
                result+='<p:sp>'+_nv('sp',contentid,nm('content',n['id'],role))+'<p:spPr>'+_xfrm(x,y+top,g['width'],height)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>'+_text(body,s['font_size'],s['font_family'] or theme['font'],s['color'] or theme['foreground'],s['font_weight']>=600 if role=='header' else False,role!='header',s['opacity'],compartment=inset)+'</p:sp>'
                if top:
                    result+='<p:sp>'+_nv('sp',nextid(),nm('divider',n['id'],role))+'<p:spPr>'+_xfrm(x,y+top,g['width'],0)+'<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="'+_emu(s['border_width'])+'">'+_fill(s['border_color'] or theme['accent'],s['opacity'])+'</a:ln></p:spPr></p:sp>'
        if src and g['shape']=='image':
            result=result.replace(text,'',1)
            match=re.fullmatch(r'data:image/(png|jpeg);base64,([A-Za-z0-9+/]+=*)',src)
            if not match:raise ValueError('DIAGRAMENGINE: PowerPoint images require inline PNG/JPEG; external/other formats are not fetched or silently dropped')
            data=base64.b64decode(match[2],validate=True);rid='rIdImage'+str(len(media)+1);name='image'+str(len(media)+1)+('.png' if match[1]=='png' else '.jpeg');media[rid]=(name,data)
            box,crop = _picture_placement(data,match[1],n['ImageParams']['fit'],x,y,g['width'],g['height'])
            picid=nextid();result+='<p:pic><p:nvPicPr><p:cNvPr id="'+str(picid)+'" name='+quoteattr(nm('image',n['id']))+' descr='+quoteattr(n['ImageParams']['alt'])+'/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="'+rid+'"/>'+crop+'<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'+_xfrm(*box)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
            labelid=nextid()
            result+='<p:sp>'+_nv('sp',labelid,nm('image-label',n['id']))+'<p:spPr>'+_xfrm(x,y,g['width'],g['height'])+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>'+text+'</p:sp>'
        return result
    def ancestors(n):
        result=[];p=n['NodeParams']['parent']
        while p is not None:result.append(_key(p));p=nodes[_key(p)]['NodeParams']['parent']
        return result
    def edge_parent(e):
        a=ancestors(nodes[_key(e['source'])]);b=ancestors(nodes[_key(e['target'])]);return next((k for k in a if k in b),None)
    def endpoint(e,role):
        n=nodes[_key(e[role])];g=n['NodeParams'];x,y=position(n);p=e['EdgeParams'][role+'_port']
        side={'LR':('right','left'),'RL':('left','right'),'TB':('bottom','top'),'BT':('top','bottom')}[d['LayoutParams']['direction']][0 if role=='source' else 1];offset=.5
        if p is None and d['LayoutParams']['algorithm']=='elk-radial' and not e['EdgeParams']['waypoints'] and _key(e['source'])!=_key(e['target']):
            other=nodes[_key(e['target' if role=='source' else 'source'])]
            ox,oy=position(other); dimensions=other['NodeParams']
            dx=ox-x+(dimensions['width']-g['width'])/2
            dy=oy-y+(dimensions['height']-g['height'])/2
            horizontal=abs(dx)-(g['width']+dimensions['width'])/2
            vertical=abs(dy)-(g['height']+dimensions['height'])/2
            if max(horizontal,vertical)>0:
                side=('right' if dx>0 else 'left') if horizontal>=vertical else ('bottom' if dy>0 else 'top')
        if p is not None:
            port=next(v for v in n['ports'] if v['id']==p);side=port['side'];offset=port['offset']
        ports = custom_ports.get(_key(n['id']), ())
        stencil = stencils.get(g['shape']) if ports else None
        # A preserved preset offers only its fixed sites.
        if stencil is None and g['shape'] in ('path','sector','terminator','input-output','subprocess','internal-storage','preparation','off-page','cloud','manual-input','manual-operation'):
            offset=.5
        dx,dy,idx={'top':(g['width']*offset,0,0),'right':(g['width'],g['height']*offset,3),'bottom':(g['width']*offset,g['height'],2),'left':(0,g['height']*offset,1)}[side]
        if g['shape']=='ellipse':
            u,v=_ellipse_site(side,offset);dx=u*g['width'];dy=v*g['height']
            # The Office preset interleaves diagonal and cardinal sites.
            site=idx if ports else 2*idx
        elif g['shape'] in ('sector','path'):
            site=idx
        elif g['shape']=='polygon' or stencil is not None:
            vertices = g['vertices'] if stencil is None else stencil
            u,v=_polygon_site(vertices,side,offset);dx=u*g['width'];dy=v*g['height'];site=idx
        elif g['shape']=='input-output':
            site={'top':1,'left':2,'bottom':4,'right':5}[side]
            dx={'top':.5,'left':.1,'bottom':.5,'right':.9}[side]*g['width']
        elif g['shape']=='cloud':
            site={'right':0,'bottom':1,'left':2,'top':3}[side]
            dx={'top':.5,'left':67/21600,'bottom':.5,'right':21582/21600}[side]*g['width']
            dy={'top':1235/21600,'left':.5,'bottom':21577/21600,'right':.5}[side]*g['height']
        else:
            site=idx
            if g['shape']=='manual-input' and side=='top':dy=.1*g['height']
            if g['shape']=='manual-operation':dx={'top':.5,'left':.1,'bottom':.5,'right':.9}[side]*g['width']
        if ports and p is not None and offset!=.5:
            site = 4 + ports.index(port)
        return x+dx,y+dy,idx,site
    def manual_preset(e):
        params=e['EdgeParams']
        if params['routing']=='curve' or not params['waypoints']:
            return None
        a,b=endpoint(e,'source'),endpoint(e,'target')
        axis=1 if a[2] in (0,2) else 0
        cross=1-axis
        spans=[b[i]-a[i] for i in (0,1)]
        flat=spans[cross]==0
        directions=((0,-1),(-1,0),(0,1),(1,0))
        def stub(at,pin):
            distance=min(16,math.hypot(at[0]-pin[0],at[1]-pin[1])/2)
            return tuple(at[i]+directions[at[2]][i]*distance for i in (0,1))
        pins=list(map(tuple,params['waypoints']))
        if params['routing']=='orthogonal':
            pins=[stub(a,pins[0]),*pins,stub(b,pins[-1])]
            path=[a[:2],pins[0]]
            for p,q in zip(pins,pins[1:]):
                path.extend(((q[0],p[1]),q))
            path.append(b[:2])
        else:
            # Literal polylines have no generated stubs or elbows.
            path=[a[:2],*pins,b[:2]]
        corners=[]
        for p in path:
            if corners and p==corners[-1]:
                continue
            if len(corners)>=2:
                u,v=corners[-2:]
                if any(u[i]==v[i]==p[i] and min(u[1-i],p[1-i])<=v[1-i]<=max(u[1-i],p[1-i]) for i in (0,1)):
                    corners[-1]=p
                    continue
            corners.append(p)
        segments = list(zip(corners, corners[1:]))
        legs = len(segments)
        style = e['EdgeStyleParams']
        # Office only accepts preset connectors. A bounded, unadorned route
        # can use native line pieces whose joints share an exact connection site.
        chain = (6 <= legs <= 24 and params['routing']=='orthogonal' and e['source']!=e['target']
                 and style['dash']=='solid' and style['opacity']==1 and not style['stroke_end']
                 and not (style['glow_color'] and style['glow_radius'] or style['halo_color'] and style['halo_radius']))
        target_axis = 1 if b[2] in (0,2) else 0
        if not (chain or 2 <= legs <= 5) or (axis + legs - 1) % 2 != target_axis:
            return None
        if not chain and (abs(spans[axis])<.01 or (not flat and abs(spans[cross])<.01)):
            return None
        for i,(p,q) in enumerate(segments):
            cross=1-(axis+i)%2
            if p[cross]!=q[cross] or chain and abs(p[1-cross]-q[1-cross])<.01:
                return None
        if chain:
            preset, values = 'chain', []
        else:
            if flat:
                if legs!=5:
                    return None
                # The two cross-axis legs can leave the endpoint line and
                # return. PowerPoint needs a nonzero extent for that guide.
                spans[1-axis]=.25
            # Office fixes the last elbow from the endpoints. Earlier turns
            # each have one editable guide, alternating along the two axes.
            preset = f'bentConnector{legs}'
            def adj(point, coordinate):
                return (point[coordinate]-a[coordinate])/spans[coordinate]*100000
            values = [adj(corners[i+1], (axis+i)%2) for i in range(legs-2)]
            if any(abs(value)>2147483647 for value in values):
                return None
        half=sum(math.dist(p,q) for p,q in segments)/2
        for p,q in segments:
            length=math.dist(p,q)
            if half<=length:
                center=tuple(p[i]+(q[i]-p[i])*half/length for i in (0,1))
                return preset,values,corners,center
            half-=length
        return None

    manual={_key(e['id']):manual_preset(e) for e in d['edges'] if e['EdgeParams']['waypoints']}
    obstacle_routes={}
    if len(nodes)<=75 and len(d['edges'])<=150:
        bodies={key:(world[key],n['NodeParams']) for key,n in nodes.items() if n['NodeParams']['shape']!='group'}
        for e in d['edges']:
            if e['EdgeParams']['routing']!='orthogonal' or e['EdgeParams']['waypoints']:
                continue
            a,b=endpoint(e,'source'),endpoint(e,'target')
            axis=1 if a[2] in (0,2) else 0
            cross=1-axis
            start,end=a[axis],b[axis]
            lower,upper=sorted((start,end))
            if upper-lower<16:
                continue
            expected=(2,0) if axis else (3,1)
            if (a[2],b[2])!=(expected if start<end else expected[::-1]):
                continue
            pad=max(8,e['EdgeStyleParams']['width']/2+4)
            boxes=[]
            excluded={_key(e['source']),_key(e['target'])}
            for key,(xy,g) in bodies.items():
                size=(g['width'],g['height'])
                x0,x1=xy[axis]-pad,xy[axis]+size[axis]+pad
                if key not in excluded and x0<upper and x1>lower:
                    boxes.append((x0,x1,xy[cross]-pad,xy[cross]+size[cross]+pad))
            middle=a[cross]
            if middle!=b[cross]:
                # Translate the native three-leg elbow along the primary axis
                # only when its default center route touches another shape.
                if abs(middle-b[cross])<.01 or not boxes:
                    continue
                destination=b[cross]
                low,high=sorted((middle,destination))
                default=(start+end)/2

                def blocked(turn):
                    first=sorted((start,turn))
                    last=sorted((turn,end))
                    return any(
                        (y0<=middle<=y1 and x0<first[1] and x1>first[0])
                        or (y0<=destination<=y1 and x0<last[1] and x1>last[0])
                        or (x0<=turn<=x1 and y0<high and y1>low)
                        for x0,x1,y0,y1 in boxes
                    )

                if not blocked(default):
                    continue
                turns={turn for x0,x1,_,_ in boxes for turn in (x0-.5,x1+.5)}
                for turn in sorted(turns,key=lambda value:(abs(value-default),value)):
                    if lower+4<=turn<=upper-4 and not blocked(turn):
                        at=(middle+destination)/2
                        center=(at,turn) if axis else (turn,at)
                        obstacle_routes[_key(e['id'])]=('bentConnector3',[(turn-start)/(end-start)*100000],center)
                        break
                continue
            blockers=[box for box in boxes if box[2]<=middle<=box[3]]
            if not blockers:
                continue
            left=lower+min(16,(min(box[0] for box in blockers)-lower)/2)
            right=upper-min(16,(upper-max(box[1] for box in blockers))/2)
            if left-lower<4 or upper-right<4:
                continue
            corridors=sorted({edge+delta for _,_,top,bottom in boxes for edge,delta in ((top,-.5),(bottom,.5))},
                             key=lambda value:(abs(value-middle),value))
            for at in corridors:
                adjustment=(at-middle)/.25*100000
                if abs(adjustment)>2147483647:
                    continue
                lo,hi=sorted((middle,at))
                if any((x0<left<x1 or x0<right<x1) and y0<hi and y1>lo or
                       x0<right and x1>left and y0<at<y1 for x0,x1,y0,y1 in boxes):
                    continue
                first,last=(left,right) if start<end else (right,left)
                center=((start+end)/2,at) if not axis else (at,(start+end)/2)
                obstacle_routes[_key(e['id'])]=('bentConnector5',[(first-start)/(end-start)*100000,
                                                adjustment,
                                                (last-start)/(end-start)*100000],center)
                break
    elbows = {}
    if _search_elbows and len(nodes)<=75 and len(d['edges'])<=150:
        for e in d['edges']:
            identity = _key(e['id'])
            source, target = _key(e['source']), _key(e['target'])
            if (e['EdgeParams']['routing']!='orthogonal' or identity in manual or identity in obstacle_routes or
                    source==target or any(nodes[k]['NodeParams']['shape'] not in ('rectangle','roundrect')
                                          for k in (source, target))):
                continue
            a, b = endpoint(e,'source'), endpoint(e,'target')
            axis = int(a[2] in (0, 2))
            pad = max(8, e['EdgeStyleParams']['width']/2+4)

            def bounds(item, margin):
                (x, y), geometry = item
                rect = (x-margin,x+geometry['width']+margin,y-margin,y+geometry['height']+margin)
                return rect[2:]+rect[:2] if axis else rect

            obstacles = [bounds(body,pad) for key,body in bodies.items() if key not in (source,target)]
            if (route := _office_elbow(a,b,bounds(bodies[source],0),bounds(bodies[target],0),obstacles)) is not None:
                elbows[identity] = route
    def caption_size(e):
        size=e['EdgeStyleParams']['font_size']
        width=max(200,size*2+16)
        lines=sum(max(1,math.ceil(len(line)*size/(width-16))) for line in e['label'].split('\n'))
        return width,max(30,lines*size*1.4+8)

    exterior_loops = {}
    if _search_elbows:
        for e in d['edges']:
            g=e['EdgeParams']
            if g['routing']!='orthogonal' or g['waypoints'] or _key(e['source'])!=_key(e['target']):
                continue
            node=nodes[_key(e['source'])]
            if node['NodeParams']['shape'] not in ('rectangle','roundrect'):
                continue
            a,b=endpoint(e,'source'),endpoint(e,'target')
            axis=int(a[2] in (0,2))
            cross=1-axis
            padding=max(28,g['arrow_size']+10,e['EdgeStyleParams']['width']+8)
            if a[2]!=b[2] or a[axis]!=b[axis] or abs(a[cross]-b[cross])<padding:
                continue
            depth=max(padding,caption_size(e)[axis]/2+12) if e['label'] else padding
            adjustment=depth/.25*100000
            if adjustment>2147483647:
                continue
            direction=1 if a[2] in (2,3) else -1
            rail=a[axis]+direction*depth
            first,last=list(a[:2]),list(b[:2])
            first[axis]=last[axis]=rail
            center=tuple((x+y)/2 for x,y in zip(first,last))
            exterior_loops[_key(e['id'])]=('bentConnector3',[direction*adjustment],(first,last),center)

    def native_route(e):
        identity=_key(e['id'])
        return manual.get(identity) or elbows.get(identity) or exterior_loops.get(identity)

    # Use the same Office caption rectangle for both canvas bounds and objects.
    # Conservative wrapping reserves readable height; Office retains editable text.
    def caption(e):
        a=endpoint(e,'source');b=endpoint(e,'target');g=e['EdgeParams']
        width,height=caption_size(e)
        route=native_route(e)
        clear=obstacle_routes.get(_key(e['id']))
        x,y=route[3] if route else clear[2] if clear else ((a[0]+b[0])/2,(a[1]+b[1])/2)
        return (x+g['label_offset_x']-width/2,y+g['label_offset_y']-height/2,width,height)
    captions={_key(e['id']):caption(e) for e in d['edges'] if e['label']}
    detours={};route_bounds=[]
    for e in d['edges']:
        route=native_route(e)
        if route:
            route_bounds.extend(route[2])
            continue
        if e['EdgeParams']['routing']!='orthogonal' or e['source']==e['target']:continue
        a=endpoint(e,'source');b=endpoint(e,'target');ns=[nodes[_key(e['source'])],nodes[_key(e['target'])]]
        horizontal=(a[2]==3 and b[2]==1 and b[0]<=a[0]) or (a[2]==1 and b[2]==3 and b[0]>=a[0])
        vertical=(a[2]==2 and b[2]==0 and b[1]<=a[1]) or (a[2]==0 and b[2]==2 and b[1]>=a[1])
        if horizontal:route_bounds.extend([(a[0]+(_BACKWARD_LEAD if a[2]==3 else -_BACKWARD_LEAD),a[1]),(b[0]+(_BACKWARD_LEAD if b[2]==3 else -_BACKWARD_LEAD),b[1])])
        elif vertical:route_bounds.extend([(a[0],a[1]+(_BACKWARD_LEAD if a[2]==2 else -_BACKWARD_LEAD)),(b[0],b[1]+(_BACKWARD_LEAD if b[2]==2 else -_BACKWARD_LEAD))])
        if horizontal and abs(b[1]-a[1])<1:
            coordinate=max(position(n)[1]+n['NodeParams']['height'] for n in ns)+30 if b[1]<a[1] else min(position(n)[1] for n in ns)-30
            detours[_key(e['id'])]=(abs(coordinate-a[1]),((a[0]+b[0])/2,coordinate))
        elif vertical and abs(b[0]-a[0])<1:
            coordinate=min(position(n)[0] for n in ns)-30 if b[0]>=a[0] else max(position(n)[0]+n['NodeParams']['width'] for n in ns)+30
            detours[_key(e['id'])]=(abs(coordinate-a[0]),(coordinate,(a[1]+b[1])/2))
    extra=route_bounds+[v[1] for v in detours.values()]+[v[2] for v in obstacle_routes.values()]

    # World translation does not enlarge a publication. Keep the native world
    # coordinates in the companion and normalize only the slide placement.
    labels=list(captions.values())+[(world[k][0]+x,world[k][1]+y,w,h) for k,(x,y,w,h) in bpmn_labels.items()]
    lefts=[xy[0] for xy in world.values()]+[c[0] for c in labels]+[v[0] for v in extra]
    tops=[xy[1] for xy in world.values()]+[c[1] for c in labels]+[v[1] for v in extra]
    rights=[world[k][0]+n['NodeParams']['width'] for k,n in nodes.items()]+[c[0]+c[2] for c in labels]+[v[0] for v in extra]
    bottoms=[world[k][1]+n['NodeParams']['height'] for k,n in nodes.items()]+[c[1]+c[3] for c in labels]+[v[1] for v in extra]
    minx=min(lefts,default=0)-30
    miny=min(tops,default=0)-30
    # One inch is the minimum size accepted by native PowerPoint slide APIs.
    w=max(96,max(rights,default=300)-minx+30)
    h=max(96,max(bottoms,default=180)-miny+30)
    span=max(w,h) if scale==1 else max(w,h)*scale
    if enforce_limit and span>5376:
        if elbows or exterior_loops:
            return drawing(d,scale=scale,id_base=id_base,naming=naming,component_id=component_id,
                           enforce_limit=enforce_limit,stop_before_shapes=stop_before_shapes,_search_elbows=False)
        raise ValueError('DIAGRAMENGINE: PowerPoint canvas exceeds 56 inches including captions; reduce manual coordinates/dimensions or caption offsets')
    if stop_before_shapes:
        return {'body':'','mapping':[],'media':{},'width':w,'height':h,'minx':minx,'miny':miny,'theme':theme}
    def connector(id,name,source,source_site,target,target_site):
        return ('<p:nvCxnSpPr><p:cNvPr id="'+str(id)+'" name='+quoteattr(name)+'/><p:cNvCxnSpPr>'
                '<a:stCxn id="'+str(source)+'" idx="'+str(source_site)+'"/>'
                '<a:endCxn id="'+str(target)+'" idx="'+str(target_site)+'"/></p:cNvCxnSpPr>'
                '<p:nvPr/></p:nvCxnSpPr>')
    def edge_markers(g, first=True, last=True):
        arrow={'triangle':'triangle','arrow':'arrow','circle':'oval','none':'none'}[g['arrowhead']]
        size='sm' if g['arrow_size']<7 else 'lg' if g['arrow_size']>10 else 'med'
        return ''.join(f'<a:{part} type="{arrow if on else "none"}" w="{size}" len="{size}"/>'
                       for part,on in [('headEnd',first and g['direction']=='bidirectional'),
                                       ('tailEnd',last and g['direction']!='undirected')])
    def edge_caption(e,origin):
        if not e['label']:
            return ''
        s=e['EdgeStyleParams']
        lx,ly,lw,lh=captions[_key(e['id'])]
        labelid=nextid();mapping.append({'kind':'edge-label','id':e['id'],'object':labelid})
        return ('<p:sp>'+_nv('sp',labelid,nm('edge-label',e['id']))+'<p:spPr>'
                +_xfrm(lx-origin[0],ly-origin[1],lw,lh)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
                '<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>'
                +_text(e['label'],s['font_size'],s['font_family'] or theme['font'],
                       s['label_color'] or s['color'] or theme['foreground'],opacity=s['opacity'],
                       highlight=theme['node'])+'</p:sp>')
    def route_chain(e,origin,points,primary,source_site,target_site):
        s=e['EdgeStyleParams'];g=e['EdgeParams']
        endpoints=[(ids[_key(e['source'])],source_site)]
        parts=[]
        for ordinal,(x,y) in enumerate(points[1:-1],1):
            joint=nextid()
            endpoints.append((joint,0))
            mapping.append({'kind':'edge-joint','id':e['id'],'object':joint,'joint':ordinal})
            name=nm('edge-joint',e['id'])+':'+str(ordinal)
            parts.append('<p:sp>'+_nv('sp',joint,name)+'<p:spPr>'
                         +_xfrm(x-origin[0]-1,y-origin[1]-1,2,2)+_ROUTE_JOINT_GEOMETRY
                         +'<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr></p:sp>')
        endpoints.append((ids[_key(e['target'])],target_site))
        for ordinal,((x,y),(u,v)) in enumerate(zip(points,points[1:]),1):
            first,last=ordinal==1,ordinal==len(points)-1
            segment=primary if first else nextid()
            name=nm('edge',e['id']) if first else nm('edge-part',e['id'])+':'+str(ordinal)
            if not first:
                mapping.append({'kind':'edge-part','id':e['id'],'object':segment,'segment':ordinal})
            nv=connector(segment,name,*endpoints[ordinal-1],*endpoints[ordinal])
            flips=(' flipH="1"' if u<x else '')+(' flipV="1"' if v<y else '')
            transform=_xfrm(min(x,u)-origin[0],min(y,v)-origin[1],abs(u-x),abs(v-y),flips)
            parts.append('<p:cxnSp>'+nv+'<p:spPr>'+transform+'<a:prstGeom prst="line"><a:avLst/></a:prstGeom>'
                         '<a:ln w="'+_emu(s['width'])+'" cap="rnd">'+_fill(s['color'] or theme['accent'])
                         +'<a:prstDash val="solid"/>'+edge_markers(g,first,last)+'</a:ln></p:spPr></p:cxnSp>')
        return ''.join(parts)
    def edge(e,origin):
        g=e['EdgeParams'];s=e['EdgeStyleParams'];x1,y1,i1,site1=endpoint(e,'source');x2,y2,i2,site2=endpoint(e,'target');id=nextid();mapping.append({'kind':'edge','id':e['id'],'object':id})
        x=min(x1,x2)-origin[0];y=min(y1,y2)-origin[1];dx=max(abs(x2-x1),.01);dy=max(abs(y2-y1),.01)
        route=native_route(e)
        clear=obstacle_routes.get(_key(e['id']))
        if route and route[0]=='chain':
            mapping[-1].update(waypointGeometry='native-chain',routeSegments=len(route[2])-1)
            return route_chain(e,origin,route[2],id,site1,site2)+edge_caption(e,origin)
        if _key(e['id']) in manual:
            mapping[-1]['waypointGeometry']='native-orthogonal' if route else 'companion-only'
        flat_manual = (route and route[0]=='bentConnector5' and
                       (x1==x2 if i1 in (0,2) else y1==y2))
        if flat_manual or _key(e['id']) in detours or (clear and clear[0]=='bentConnector5'):
            if i1 in (0,2):dx=max(dx,.25)
            else:dy=max(dy,.25)
        # A same-side loop needs normal extent for its out-and-back guide.
        if _key(e['id']) in exterior_loops:
            if i1 in (0,2):dy=.25
            else:dx=.25
        nv=connector(id,nm('edge',e['id']),ids[_key(e['source'])],site1,ids[_key(e['target'])],site2)
        markers=edge_markers(g)
        # A clockwise quarter turn takes local +x down the slide and local +y
        # left. Apply flips before rotation so the path starts at its source.
        if i1 in (0,2) and (route or g['routing']!='straight'):
            transform=_xfrm(x+(dx-dy)/2,y+(dy-dx)/2,dy,dx,' rot="5400000"'+(' flipH="1"' if y2<y1 else '')+(' flipV="1"' if x2>=x1 else ''))
        else:transform=_xfrm(x,y,dx,dy,(' flipH="1"' if x2<x1 else '')+(' flipV="1"' if y2<y1 else ''))
        preset={'straight':'line','orthogonal':'bentConnector3','curve':'curvedConnector3'}[g['routing']];adjust='<a:avLst/>'
        # A backward port faces away from the other shape. Negative adj1/adj3 pull both
        # legs outside the box, so the stroke leaves the source site and enters the target
        # site instead of running back through the nodes. Curves need the same legs;
        # curvedConnector3 has no adj and its tangent points into the shape.
        backward_horizontal=(i1==3 and i2==1 and x2<=x1) or (i1==1 and i2==3 and x2>=x1)
        backward_vertical=(i1==2 and i2==0 and y2<=y1) or (i1==0 and i2==2 and y2>=y1)
        if g['routing'] in ('orthogonal','curve') and e['source']!=e['target'] and (backward_horizontal or backward_vertical):
            preset='bentConnector5' if g['routing']=='orthogonal' else 'curvedConnector5';length,cross=(dy,dx) if backward_vertical else (dx,dy);stub=_BACKWARD_LEAD/length*100000
            middle=-detours[_key(e['id'])][0]/cross*100000 if _key(e['id']) in detours else 50000
            adjust='<a:avLst>'+''.join('<a:gd name="'+name+'" fmla="val '+str(round(value))+'"/>' for name,value in [('adj1',-stub),('adj2',middle),('adj3',100000+stub)])+'</a:avLst>'
        if route:
            preset,values,_,_=route
            adjust='<a:avLst>'+''.join(f'<a:gd name="adj{i}" fmla="val {round(value)}"/>' for i,value in enumerate(values,1))+'</a:avLst>'
        elif clear:
            preset,values,_=clear
            adjust='<a:avLst>'+''.join(f'<a:gd name="adj{i}" fmla="val {round(value)}"/>' for i,value in enumerate(values,1))+'</a:avLst>'
        props=transform+'<a:prstGeom prst="'+preset+'">'+adjust+'</a:prstGeom><a:ln w="'+_emu(s['width'])+'">'+_stroke(s['color'] or theme['accent'],s['stroke_end'],s['opacity'])+'<a:prstDash val="'+{'solid':'solid','dashed':'dash','dotted':'dot'}[s['dash']]+'"/>'+markers+'</a:ln>'+_effects(s)
        result='<p:cxnSp>'+nv+'<p:spPr>'+props+'</p:spPr></p:cxnSp>'
        return result+edge_caption(e,origin)
    children_by_parent={}
    for n in sorted(d['nodes'],key=lambda n:n['NodeParams']['z_index']):
        parent=n['NodeParams']['parent']
        children_by_parent.setdefault(None if parent is None else _key(parent),[]).append(n)
    edges_by_parent={}
    for e in sorted(d['edges'],key=lambda e:e['EdgeParams']['z_index']):
        edges_by_parent.setdefault(edge_parent(e),[]).append(e)

    def contents(parent=None):
        origin=world[parent] if parent is not None else (minx,miny)
        result=[]
        for n in children_by_parent.get(parent,()):
            k=_key(n['id']);g=n['NodeParams'];x,y=world[k][0]-origin[0],world[k][1]-origin[1];mapping.append({'kind':'node','id':n['id'],'object':ids[k]})
            if g['shape']=='group' or _sections(n, scale):
                container=nextid();xf='<a:xfrm><a:off x="'+_emu(x)+'" y="'+_emu(y)+'"/><a:ext cx="'+_emu(g['width'])+'" cy="'+_emu(g['height'])+'"/><a:chOff x="0" y="0"/><a:chExt cx="'+_emu(g['width'])+'" cy="'+_emu(g['height'])+'"/></a:xfrm>'
                mapping.append({'kind':'content-group' if g['shape']!='group' else 'group','id':n['id'],'object':container})
                result.append('<p:grpSp>'+_nv('grpSp',container,nm('group',n['id']))+'<p:grpSpPr>'+xf+'</p:grpSpPr>'+shape(n,0,0,ids[k],g['shape']=='group')+(contents(k) if g['shape']=='group' else '')+'</p:grpSp>')
            else:
                result.append(shape(n,x,y,ids[k]))
        result.extend(edge(e,origin) for e in edges_by_parent.get(parent,()))
        return ''.join(result)
    body=contents()
    return {'body':body,'mapping':mapping,'media':media,'width':w,'height':h,'minx':minx,'miny':miny,'theme':theme}

def export_pptx(d,path):
    """Convert an already validated canonical document into one editable slide.

    The complete native document and shape mapping are embedded as custom XML.
    Manual PowerPoint edits are not reverse-imported into that original document.
    """
    built=drawing(d)
    body,mapping,media,w,h,theme=built['body'],built['mapping'],built['media'],built['width'],built['height'],built['theme']
    parts=json.loads(Path(__file__).with_name('assets').joinpath('pptx/template.json').read_text(encoding='utf8'))
    rootnv=_nv('grpSp',1,'')+'<p:grpSpPr/>'
    parts['ppt/slides/slide1.xml']=HEADER+f'<p:sld xmlns:a="{A}" xmlns:r="{R}" xmlns:p="{P}"><p:cSld name='+quoteattr(d['title'])+'><p:bg><p:bgPr>'+_fill(theme['background'])+'<a:effectLst/></p:bgPr></p:bg><p:spTree>'+rootnv+body+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    parts['ppt/presentation.xml']=HEADER+f'<p:presentation xmlns:a="{A}" xmlns:r="{R}" xmlns:p="{P}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="'+_emu(w)+'" cy="'+_emu(h)+'" type="custom"/><p:notesSz cx="6858000" cy="9144000"/><p:custDataLst><p:custData r:id="rId3"/></p:custDataLst></p:presentation>'
    payload={'document':d,'objects':mapping,'units':'diagram pixels at 96dpi; 9525 EMU/pixel','limitations':'PowerPoint edits are not imported; native connector routing/font metrics may differ; edge labels independent; representable orthogonal routes use editable presets or attached connector chains; other pins stay in the companion; unsupported shape port offsets may use native midpoint sites'}
    parts['customXml/item1.xml']=HEADER+'<diagramengine xmlns="https://diagramengine.local/pptx/v1">'+escape(_json(payload))+'</diagramengine>'
    overrides=['/ppt/presentation.xml','/ppt/slideMasters/slideMaster1.xml','/ppt/slideLayouts/slideLayout1.xml','/ppt/slides/slide1.xml','/ppt/theme/theme1.xml']
    types=['presentation','slideMaster','slideLayout','slide','theme'];content=['application/vnd.openxmlformats-officedocument.presentationml.'+v+'+xml' for v in types];content[0]='application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml';content[-1]='application/vnd.openxmlformats-officedocument.theme+xml'
    overrides.append('/customXml/itemProps1.xml');content.append('application/vnd.openxmlformats-officedocument.customXmlProperties+xml')
    parts['[Content_Types].xml']=HEADER+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>'+''.join('<Override PartName="'+part+'" ContentType="'+typ+'"/>' for part,typ in zip(overrides,content))+'</Types>'
    for rid,(name,data) in media.items():
        parts['ppt/media/'+name]=data
        parts['ppt/slides/_rels/slide1.xml.rels']=parts['ppt/slides/_rels/slide1.xml.rels'].replace('</Relationships>','<Relationship Id="'+rid+'" Type="'+R+'/image" Target="../media/'+name+'"/></Relationships>')
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        for name,data in parts.items():z.writestr(name,data.encode('utf8') if isinstance(data,str) else data)
    from .slides import write_legacy_manifest
    write_legacy_manifest(d,path,built)
    return str(path)

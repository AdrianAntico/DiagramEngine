import hashlib,json,time
from importlib.resources import files
import diagramengine as de
start=time.perf_counter
def measure(op):
    t=start(); result=op()
    return 1000*(start()-t),result
stats={}
stats['assets'],bundle=measure(de.Assets)
res=files(de).joinpath('assets')
stats['runtime_read'],script=measure(lambda:res.joinpath('runtime.js').read_text(encoding='utf8'))
stats['runtime_escape'],script=measure(lambda:script.replace('</script','<\\/script').replace('</style><script','<\\/style><script'))
stats['style_read'],style=measure(lambda:res.joinpath('style.css').read_text(encoding='utf8'))
assert str(bundle)=='<style data-diagramengine-assets="style">'+style+'</style><script data-diagramengine-assets="runtime">'+script+'</script>'
d=de.Open('dense.json')
stats['open'],checked=measure(lambda:de.Open(d))
stats['encode'],raw=measure(lambda:json.dumps(checked,ensure_ascii=True,allow_nan=False))
stats['render_first'],a=measure(lambda:de.Render(d,assets=False,mode='reader'))
stats['render_repeat'],b=measure(lambda:de.Render(d,assets=False,mode='reader'))
assert str(a)==str(b)
print(json.dumps(stats))

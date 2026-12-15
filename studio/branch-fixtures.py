"""Generate five seven-node recognition challenges with independent ground truth."""
from pathlib import Path
import json
import random
import sys
from PIL import Image, ImageDraw, ImageFont


def generate(folder, seed):
    rng = random.Random(seed)
    folder.mkdir(parents=True, exist_ok=True)
    for i, labels in enumerate((
        'Fulfillment|Packing|Delivery|Fragile|Standard|Local|Express',
        'Incident|Assess risk|Review data|Escalate|Monitor|Restore|Investigate',
        'Research|Discovery|Analysis|Interviews|Recruitment|Model fit|Validation',
        'Supply chain|Warehouse|Dispatch|Receiving|Returns|Drivers|Scheduling',
        'Operations|Regional hubs|Head office|North|South|Accounting|Payroll',
    )):
        image = Image.new('RGB', (1400, 660), ('#fafbff','#101a2f')[i%2])
        draw = ImageDraw.Draw(image)
        ink = ('#255b97','#75caf7')[i%2]
        text = ('#14273a','#f1f7ff')[i%2]
        font = ImageFont.truetype(('arial','segoeui','calibri')[i%3]+'.ttf', 14+i)
        nodes = []
        names = labels.split('|')
        rng.shuffle(names)
        for n, label in enumerate(names):
            x = (700,350,1050,175,525,875,1225)[n]+rng.randint(-34,34)
            y = (75,305,305,545,545,545,545)[n]+rng.randint(-23,23)
            nodes.append(dict(x=x, y=y, label=label))
        links = []
        for parent in range(3):
            a = nodes[parent]
            y = a['y']+rng.randint(85,125)
            for k in (2*parent+1,2*parent+2):
                b = nodes[k]
                links.append([parent,k])
                x, end = b['x'], b['y']-46
                draw.line([(a['x'],a['y']+46),(a['x'],y),(x,y),(x,end)],ink,2+i%2)
                draw.polygon([(x-9,end-18),(x+9,end-18),(x,end)],ink)
        for n in nodes:
            x,y=n['x'],n['y']
            draw.rounded_rectangle((x-112,y-46,x+112,y+46),radius=i*3,outline=ink,width=2)
            draw.text((x,y),n['label'],text,font=font,anchor='mm')
        image.save(folder/f'fork{i}.png')
        (folder/f'fork{i}.json').write_text(json.dumps(dict(nodes=nodes,links=links)))


if __name__=='__main__':
    generate(Path(sys.argv[1]),int(sys.argv[2]))

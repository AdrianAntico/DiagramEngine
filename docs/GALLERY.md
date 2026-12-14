# Diagram gallery

These examples use illustrative inputs. Run commands from the checkout after [installing DiagramEngine](../README.md#quick-start). Install Node.js 18+ for templates and 3D compilation. Open an HTML file locally. Keep the JSON to edit later.

[Recreate all previews](../examples/render-gallery.py) with `python -m pip install playwright`, `python -m playwright install chromium` and `python examples/render-gallery.py previews`.

## Machines in motion

### Watch the standby pump take the load

![Watch the standby pump take the load](images/atlas/pump-transfer.png)

[Python](../examples/pump-transfer-motion.py)

```sh
python examples/pump-transfer-motion.py out
```

### Follow a part through dimensional inspection

![Follow a part through dimensional inspection](images/atlas/inspection-cell.png)

[Python](../examples/inspection-cell-motion.py)

```sh
python examples/inspection-cell-motion.py out
```

### Turn rotation into linear travel

![Turn rotation into linear travel](images/atlas/rack-drive.png)

[Python](../examples/rack-drive-motion.py)

```sh
python examples/rack-drive-motion.py out
```

### Compare displacement and damping

![Compare displacement and damping](images/atlas/damped-oscillator.png)

[Python](../examples/damped-oscillator-motion.py)

```sh
python examples/damped-oscillator-motion.py out
```

## 3D assemblies

### Look inside a V8 engine

![Look inside a V8 engine](images/atlas/ls1.png)

[Python](../examples/scene3d-ls1.py) · [R](../examples/scene3d-ls1.R)

```sh
python examples/scene3d-ls1.py out/ls1.scene3d.json --compile
```

### Inspect a cylinder in section

![Inspect a cylinder in section](images/atlas/single.png)

[Python](../examples/scene3d-single.py) · [R](../examples/scene3d-single.R)

```sh
python examples/scene3d-single.py out/single.scene3d.json --compile
```

### Trace the coupler through one revolution

![Trace the coupler through one revolution](images/atlas/fourbar.png)

[Python](../examples/scene3d-fourbar.py) · [R](../examples/scene3d-fourbar.R)

```sh
python examples/scene3d-fourbar.py out/fourbar.scene3d.json --compile
```

## Networks and decisions

### Where does an urgent call go?

![Where does an urgent call go?](images/atlas/dispatch.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### From container ship to inland depot

![From container ship to inland depot](images/atlas/harbour.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### Which links survive a cut?

![Which links survive a cut?](images/atlas/backbone.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### From reservoir to tap

![From reservoir to tap](images/atlas/water.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### Which signals reach the archive?

![Which signals reach the archive?](images/atlas/observatory.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### Who signs off on a story?

![Who signs off on a story?](images/atlas/editorial.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### One purchase, two ledgers

![One purchase, two ledgers](images/atlas/routing.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### Who owns the next cut?

![Who owns the next cut?](images/atlas/studio.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### When does a flood warning fire?

![When does a flood warning fire?](images/atlas/weather.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

### Where can the microgrid send power?

![Where can the microgrid send power?](images/atlas/power.png)

[Python](../examples/fieldwork.py)

```sh
python examples/fieldwork.py out
```

## Business systems

### Executive release decision

![Executive release decision](images/atlas/executive-process.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Cross-functional purchase approval

![Cross-functional purchase approval](images/atlas/cross-functional-bpmn.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Cloud deployment architecture

![Cloud deployment architecture](images/atlas/software-architecture.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Order fulfillment data model

![Order fulfillment data model](images/atlas/database-erd.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Release workflow classes

![Release workflow classes](images/atlas/class-uml.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Operations organization

![Operations organization](images/atlas/organization.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Scientific relationship hypothesis

![Scientific relationship hypothesis](images/atlas/scientific-relationships.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

### Customer retention strategy

![Customer retention strategy](images/atlas/strategy-map.png)

[Python](../examples/professional-gallery.py) · [R](../examples/professional-gallery.R)

```sh
python examples/professional-gallery.py out --reader-only
```

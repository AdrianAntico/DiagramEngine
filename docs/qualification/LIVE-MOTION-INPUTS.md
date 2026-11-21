# Retained live motion inputs

The baseline browser exposed `SeekMotion` for applying external values. In an actual LS1 reader, applying a new RPM through that method while the timeline played stopped its transport. A second override also replaced the first record, requiring the host to retain the entire input set.

The motion extension now accepts partial input records through `UpdateMotionInputs`. An accepted update samples the projected timeline position, merges the supplied values, and retains transport and camera state. The canonical DiagramEngine document stays untouched. The same operation is used by the player's parameter fields.

![Rendered rack-and-pinion study at a supplied encoder pose](../images/rack-motion-drive.png)

The rack has 20 pinion teeth and a 72 mm pitch radius. The measured linear motion uses the signed relation `-r × θ` for the screen orientation. Torque is a supplied observation. The regular teeth are illustrative. The reference explainer provides a richer treatment of exact tooth shape and tooth contact. [Gears by Bartosz Ciechanowski](https://ciechanow.ski/gears/)

## Reproduce

```console
python examples/rack-drive-motion.py rack-output
python -m pytest tests/test_live_motion_inputs.py
```

Open the generated HTML and choose **Motion**, then **Play**. The prepared encoder and torque signals play across the cycle. The generated R and Python programs rebuild the same source and motion tracks. From a host with the preview open, pass `{signals: {encoder: .6, torque: 3.25}}` to the editor's `UpdateMotionInputs`. The visible rack position is −43.2 mm.

The retained Chrome test applied two partial host updates during actual playback, confirmed the timeline kept advancing, checked a rendered rack transform, refused an unknown signal atomically, and returned individual and full overrides to prepared samples. The exact native graph and authored numeric values survived generated R/Python reconstruction. This qualification covers input delivery and planar pitch kinematics.

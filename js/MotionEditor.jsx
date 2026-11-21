import React, {useLayoutEffect, useMemo, useRef, useState} from "react";
import {key, parseData, stringifyData} from "./model.js";
import {compileMotion, motionField, motionProperties, sampleMotion} from "./motion.js";

const propertyLabels = {
  x: "Horizontal position", y: "Vertical position", width: "Width", height: "Height",
  rotation: "Rotation", scale: "Scale", opacity: "Opacity", fill: "Fill", stroke: "Stroke",
  label: "Label", value: "Numeric readout", visible: "Visibility", vertices: "Polygon vertices",
  waypoints: "Connector waypoints",
};
const geometry = new Set(["vertices", "waypoints"]);
const stepped = new Set(["label", "visible"]);
const empty = {version: 1, duration: 2, fps: 30, rate: 1, loop: false,
  tracks: [], parameters: [], signals: [], events: []};
const typedKey = (kind, id) => kind + ":" + key(id);
const label = (kind, item) => (item.label?.trim() || (kind === "node" ? "Unnamed node" : "Unnamed connection")) +
  " · " + (typeof item.id === "number" ? "number " : "ID ") + stringifyData(item.id);
const numericText = value => Object.is(value, -0) ? "-0" : String(value);
const decimal = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

function number(value, name) {
  if ((typeof value === "string" && !decimal.test(value.trim())) || !Number.isFinite(Number(value)))
    throw Error(name + " requires a number.");
  return Number(value);
}

function frameValue(property, value) {
  if (geometry.has(property)) return typeof value === "string" ? parseData(value) : value;
  if (stepped.has(property) || property === "fill" || property === "stroke") return value;
  return number(value, propertyLabels[property]);
}

function layoutDraft(base) {
  return {...base,
    tracks: base.tracks.map((track, index) => ({...track, rowKey: index, expressionDriven: track.expression !== null,
      keyframes: track.keyframes.map((frame, rowKey) => ({...frame, rowKey}))})),
    parameters: base.parameters.map((parameter, rowKey) => ({...parameter, rowKey})),
    events: base.events.map((event, rowKey) => ({...event, rowKey})),
  };
}

function timelineFrom(draft) {
  const tracks = draft.tracks.map(({rowKey, expressionDriven, ...track}) => ({
    ...track, decimals: number(track.decimals, "Decimal places"),
    expression: expressionDriven && typeof track.expression === "object" && track.expression !== null &&
      Object.hasOwn(track.expression, "input") ? parseData(track.expression.input) : track.expression,
    keyframes: track.keyframes.map(({time, value}) => ({
      time: number(time, "Keyframe time"), value: frameValue(track.property, value),
    })).sort((a, b) => a.time - b.time),
  }));
  const parameters = draft.parameters.map(({rowKey, ...parameter}) => ({
    ...parameter, value: number(parameter.value, "Parameter default"),
    minimum: number(parameter.minimum, "Parameter minimum"), maximum: number(parameter.maximum, "Parameter maximum"),
  }));
  const events = draft.events.map(({rowKey, ...event}) => ({...event, time: number(event.time, "Cue time")}));
  const {clock, ...rest} = draft;
  return {...rest, tracks, parameters, events, duration: number(draft.duration, "Duration"),
    fps: number(draft.fps, "Frames per second"), rate: number(draft.rate, "Playback rate"),
    ...(clock?.parameter ? {clock: {...clock, reference: number(clock.reference, "Clock reference")}} : {})};
}

function color(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function initialValue(kind, object, property) {
  if (property === "label") return (object.label ?? "").slice(0, 1000);
  if (property === "value") return 0;
  if (property === "visible") return true;
  if (property === "scale") return 1;
  const style = kind === "node" ? object.NodeStyleParams : object.EdgeStyleParams;
  if (property === "fill") return color(style.fill, "#FFFFFF");
  if (property === "stroke") return color(kind === "node" ? style.border_color : style.color, "#223344");
  if (property === "opacity") return style.opacity ?? 1;
  if (property === "vertices") return object.NodeParams.vertices;
  if (property === "waypoints") return object.EdgeParams.waypoints ?? [];
  return object.NodeParams[property] ?? 0;
}

function Input({label, value, onChange, numeric = false, ...attributes}) {
  return <label>{label}<input value={numeric ? numericText(value) : value}
    inputMode={numeric ? "decimal" : undefined} onChange={event => onChange?.(event.target.value)} {...attributes}/></label>;
}

function FrameValue({property, value, onChange}) {
  if (property === "visible") return <label>Value<select value={String(value)}
    onChange={event => onChange(event.target.value === "true")}><option value="true">Visible</option>
    <option value="false">Hidden</option></select></label>;
  if (geometry.has(property)) return <label>Coordinate pairs<textarea rows={2}
    value={typeof value === "string" ? value : stringifyData(value)}
    onChange={event => onChange(event.target.value)}/></label>;
  if (property === "fill" || property === "stroke")
    return <label>Color, as #RRGGBB<input value={value} maxLength={7}
      onChange={event => onChange(event.target.value)}/></label>;
  return <Input label="Value" value={value} numeric={property !== "label"} onChange={onChange}/>;
}

function addKeyframe(track, duration, rowKey) {
  const end = number(duration, "Duration");
  if (end <= 0) throw Error("Set a positive duration before adding a keyframe.");
  const frames = track.keyframes.map(frame => ({...frame, time: number(frame.time, "Keyframe time")}))
    .sort((a, b) => a.time - b.time);
  if (frames.some(frame => frame.time < 0 || frame.time > end))
    throw Error("Move existing keyframes inside the timeline first.");
  let gap = {start: 0, end: 0, value: frames[0].value};
  let previous = {time: 0, value: frames[0].value};
  for (const frame of [...frames, {time: end}]) {
    if (frame.time - previous.time > gap.end - gap.start)
      gap = {start: previous.time, end: frame.time, value: previous.value};
    previous = frame;
  }
  const time = gap.start + (gap.end - gap.start) / 2;
  if (time === gap.start || time === gap.end) throw Error("No distinct keyframe fits this duration.");
  return [...track.keyframes, {time, value: gap.value, rowKey}].sort((a, b) => Number(a.time) - Number(b.time));
}

function TrackFields({track, update, add, remove}) {
  const frames = track.keyframes;
  const changeFrame = (index, field, value) => update({keyframes: frames.map((frame, row) =>
    row === index ? {...frame, [field]: value} : frame)});
  const expression = track.expression;
  return <>
    {track.expressionDriven
      ? <label>Expression<textarea aria-label="Expression" rows={3} spellCheck={false}
        value={typeof expression === "object" && expression !== null && Object.hasOwn(expression, "input")
          ? expression.input : stringifyData(expression, 2)}
        onChange={event => update({expression: {input: event.target.value}})}/></label>
      : <>
        <label>Interpolation<select value={track.interpolation} onChange={event => update({interpolation: event.target.value})}>
          {!stepped.has(track.property) && <option value="linear">Linear</option>}
          <option value="step">Step</option>
        </select></label>
        {frames.map((frame, index) => <fieldset className="de-motion-frame" key={frame.rowKey}>
          <legend>Keyframe {index + 1}</legend>
          <Input label="Time (s)" value={frame.time} numeric onChange={value => changeFrame(index, "time", value)}/>
          <FrameValue property={track.property} value={frame.value} onChange={value => changeFrame(index, "value", value)}/>
          <button type="button" disabled={frames.length === 1} aria-label={"Remove keyframe " + (index + 1)}
            onClick={() => update({keyframes: frames.filter((_, row) => row !== index)})}>Remove</button>
        </fieldset>)}
        <button type="button" disabled={frames.length >= 4096} onClick={add}>Add keyframe</button>
      </>}
    {track.property === "value" && <div className="de-motion-grid">
      <Input label="Prefix" value={track.prefix} onChange={prefix => update({prefix})} maxLength={40}/>
      <Input label="Suffix" value={track.suffix} onChange={suffix => update({suffix})} maxLength={40}/>
      <Input label="Decimal places" value={track.decimals} onChange={decimals => update({decimals})} numeric/>
    </div>}
    <button type="button" onClick={remove}>Remove track</button>
  </>;
}

export function MotionEditor({document, onSave, onCancel, selection}) {
  const current = document.metadata[motionField];
  const [draft, setDraft] = useState(() => layoutDraft(current ?? empty));
  const nextKey = useRef(20_001);
  const dialog = useRef(null);
  const addButton = useRef(null);
  const newTrackFocus = useRef(false);
  const [problem, setProblem] = useState("");
  const [search, setSearch] = useState("");
  const [propertyChoice, setProperty] = useState("");
  const [driver, setDriver] = useState("keyframes");
  const [openTrack, setOpenTrack] = useState(null);
  const [removing, setRemoving] = useState(false);
  const targets = useMemo(() => new Map([
    ...document.nodes.map(item => [typedKey("node", item.id), {kind: "node", item}]),
    ...document.edges.map(item => [typedKey("edge", item.id), {kind: "edge", item}]),
  ]), [document]);
  const [targetChoice, setTarget] = useState(() => selection?.nodes?.length === 1
    ? typedKey("node", selection.nodes[0]) : selection?.edges?.length === 1 ? typedKey("edge", selection.edges[0]) : "");
  const target = targets.get(targetChoice) ?? targets.values().next().value;
  const available = target ? [...motionProperties[target.kind]].filter(property =>
    (property !== "vertices" || target.item.NodeParams.shape === "polygon") &&
    !draft.tracks.some(track => track.kind === target.kind && key(track.target) === key(target.item.id) &&
      (track.property === property || ["label", "value"].includes(track.property) && ["label", "value"].includes(property)))) : [];
  const property = available.includes(propertyChoice) ? propertyChoice : available[0];
  const targetKey = target ? typedKey(target.kind, target.item.id) : "";
  const query = search.trim().toLowerCase();
  const matches = useMemo(() => {
    const shown = [];
    for (const [itemKey, item] of targets) {
      if (itemKey !== targetKey && label(item.kind, item.item).toLowerCase().includes(query))
        shown.push([itemKey, item]);
      if (shown.length === 50) break;
    }
    return shown;
  }, [query, targets, targetKey]);
  useLayoutEffect(() => {
    if (newTrackFocus.current) {
      newTrackFocus.current = false;
      dialog.current?.querySelector("details[open] > summary")?.focus();
    }
  }, [openTrack]);
  const change = updates => {
    setProblem("");
    setDraft(value => ({...value, ...updates}));
  };
  const editTrack = (index, updates) => {
    setProblem("");
    setDraft(value => ({...value, tracks:
      value.tracks.map((track, row) => row === index ? {...track, ...updates} : track)}));
  };
  const editParameter = (index, updates) => {
    setProblem("");
    setDraft(value => ({...value, parameters:
      value.parameters.map((parameter, row) => row === index ? {...parameter, ...updates} : parameter)}));
  };
  const editCue = (index, updates) => {
    change({events: draft.events.map((event, row) => row === index ? {...event, ...updates} : event)});
  };
  const act = run => {
    try { setProblem(""); run(); }
    catch (error) { setProblem(error.message); }
  };
  function newTrack() {
    const duration = number(draft.duration, "Duration");
    if (duration <= 0) throw Error("Set a positive duration before adding a track.");
    const {kind, item} = target;
    const value = initialValue(kind, item, property), expressionDriven = driver === "expression";
    const expression = geometry.has(property) ? ["points", ...value.flat()] : value;
    const rowKey = nextKey.current++;
    change({tracks: [...draft.tracks, {kind, target: item.id, property, rowKey, expressionDriven,
      keyframes: expressionDriven ? [] : [{time: 0, value, rowKey: 0}, {time: duration, value, rowKey: 1}],
      expression: expressionDriven ? expression : null, interpolation: stepped.has(property) ? "step" : "linear",
      prefix: "", suffix: "", decimals: 0,
    }]});
    newTrackFocus.current = true;
    setOpenTrack(rowKey);
  }
  function submit(event) {
    event.preventDefault();
    act(() => {
      if (removing) { onSave(null); return; }
      const timeline = timelineFrom(draft);
      const plan = compileMotion(document, timeline);
      for (const time of [0, timeline.duration / 2, timeline.duration]) sampleMotion(plan, time);
      onSave(timeline);
    });
  }
  return <form className="de-motion-editor" ref={dialog} onSubmit={submit}>
    <div className="de-authoring-fields">
      {removing ? <p>Saving removes motion tracks, parameters, signals and timeline markers from this diagram.</p> : <>
        <div className="de-motion-grid">
          <Input label="Duration (s)" value={draft.duration} onChange={duration => change({duration})} numeric/>
          <Input label="Frames per second" value={draft.fps} onChange={fps => change({fps})} numeric/>
          <Input label="Playback rate" value={draft.rate} onChange={rate => change({rate})} numeric/>
          <label className="de-motion-check"><input type="checkbox" checked={draft.loop}
            onChange={event => change({loop: event.target.checked})}/>Loop</label>
        </div>
        {(draft.parameters.length > 0 || draft.clock?.parameter) && <div className="de-motion-grid">
          <label>Clock speed parameter<select value={draft.clock?.parameter ?? ""}
            onChange={event => change({clock: event.target.value
              ? {parameter: event.target.value, reference: draft.clock?.reference ?? 1} : undefined})}>
            <option value="">Fixed timeline speed</option>
            {draft.clock?.parameter && !draft.parameters.some(parameter => parameter.name === draft.clock.parameter) &&
              <option value={draft.clock.parameter}>Missing parameter ({draft.clock.parameter})</option>}
            {draft.parameters.map(parameter => <option key={parameter.rowKey} value={parameter.name}>
              {parameter.label || parameter.name}
            </option>)}
          </select></label>
          {draft.clock?.parameter && <Input label="Clock reference" value={draft.clock.reference}
            onChange={reference => change({clock: {...draft.clock, reference}})} numeric/>}
        </div>}
        <fieldset className="de-motion-new">
          <legend>Add a motion track</legend>
          {targets.size > 50 && <Input label="Find node or connection" value={search} onChange={setSearch}/>}
          <div className="de-motion-grid">
            <label>Target<select value={targetKey} onChange={event => setTarget(event.target.value)}>
              {!target && <option value="">Add a node or connection first</option>}
              {target && <option value={targetKey}>{label(target.kind, target.item)}</option>}
              {matches.map(([id, item]) => <option key={id} value={id}>{label(item.kind, item.item)}</option>)}
            </select></label>
            <label>Property<select value={property ?? ""} onChange={event => setProperty(event.target.value)}>
              {!property && <option value="">No available properties</option>}
              {available.map(value => <option key={value} value={value}>{propertyLabels[value]}</option>)}
            </select></label>
            <label>Source<select value={driver} onChange={event => setDriver(event.target.value)}>
              <option value="keyframes">Keyframes</option>
              <option value="expression">Expression</option>
            </select></label>
          </div>
          <button type="button" ref={addButton} disabled={!property || draft.tracks.length >= 256}
            onClick={() => act(newTrack)}>Add track</button>
        </fieldset>
        {draft.tracks.map((track, index) => {
          const item = targets.get(typedKey(track.kind, track.target))?.item;
          return <details className="de-motion-track" key={track.rowKey} open={openTrack === track.rowKey}
            onToggle={event => {
              const opened = event.currentTarget.open;
              setOpenTrack(previous => opened ? track.rowKey : previous === track.rowKey ? null : previous);
            }}>
            <summary>{propertyLabels[track.property]} · {item ? label(track.kind, item) : stringifyData(track.target)}</summary>
            <TrackFields track={track} update={updates => editTrack(index, updates)}
              add={() => act(() => editTrack(index, {keyframes: addKeyframe(track, draft.duration, nextKey.current++)}))}
              remove={() => {
                change({tracks: draft.tracks.filter((_, row) => row !== index)});
                addButton.current?.focus();
              }}/>
          </details>;
        })}
        <details className="de-motion-advanced">
          <summary>Parameters and external inputs</summary>
          <p>Expressions can reference these parameters and the supplied signals. Expressions use DiagramEngine operations such as ["parameter", "speed"].</p>
          {draft.parameters.map((parameter, index) => <fieldset key={parameter.rowKey}>
            <legend>Parameter {index + 1}</legend>
            <div className="de-motion-grid">
              {["name", "label", "unit", "value", "minimum", "maximum"].map(field => <Input key={field}
                label={field === "value" ? "Default" : field[0].toUpperCase() + field.slice(1)}
                value={parameter[field]} numeric={["value", "minimum", "maximum"].includes(field)}
                onChange={value => editParameter(index, {[field]: value})}/>)}
            </div>
            <button type="button" aria-label={"Remove parameter " + (index + 1)}
              onClick={() => change({parameters: draft.parameters.filter((_, row) => row !== index)})}>Remove</button>
          </fieldset>)}
          <button type="button" disabled={draft.parameters.length >= 64} onClick={() => {
            const names = new Set([...draft.parameters, ...draft.signals].map(item => item.name));
            let index = 1;
            while (names.has("parameter" + index)) index++;
            change({parameters: [...draft.parameters, {name: "parameter" + index, label: "", unit: "",
              value: 0, minimum: 0, maximum: 1, rowKey: nextKey.current++}]});
          }}>Add parameter</button>
          {draft.signals.length > 0 && <ul>{draft.signals.map(signal =>
            <li key={signal.name}>{signal.name} · {signal.keyframes.length} samples</li>)}</ul>}
        </details>
        <details className="de-motion-advanced">
          <summary>Timeline cues</summary>
          {draft.events.map((cue, index) => <fieldset key={cue.rowKey}>
            <legend>Cue {index + 1}</legend>
            <div className="de-motion-grid">
              <Input label="Cue ID" value={cue.name} readOnly/>
              <Input label="Cue label" value={cue.label} maxLength={120}
                onChange={label => editCue(index, {label})}/>
              <Input label="Cue time (s)" value={cue.time} numeric
                onChange={time => editCue(index, {time})}/>
            </div>
            <button type="button" aria-label={"Remove cue " + (index + 1)}
              onClick={() => change({events: draft.events.filter((_, row) => row !== index)})}>Remove</button>
          </fieldset>)}
          <button type="button" disabled={draft.events.length >= 512} onClick={() => act(() => {
            const names = new Set(draft.events.map(event => event.name));
            let index = 1;
            while (names.has("cue" + index)) index++;
            const time = number(draft.duration, "Duration") / 2;
            change({events: [...draft.events, {name: "cue" + index, label: "Cue " + index,
              time, rowKey: nextKey.current++}]});
          })}>Add cue</button>
          {draft.events.length > 0 && <p>Use an event expression such as {stringifyData(["event", draft.events[0].name])}
            {" "}to drive a Boolean track after a cue's time.</p>}
        </details>
      </>}
    </div>
    {problem && <p className="de-motion-error" role="alert">{problem}</p>}
    <footer>
      {current && <button type="button" onClick={() => { setRemoving(!removing); setProblem(""); }}>
        {removing ? "Keep editing" : "Remove motion"}
      </button>}
      <button type="button" onClick={onCancel}>Cancel</button>
      <button type="submit" className="de-primary">{removing ? "Save removal" : "Save motion"}</button>
    </footer>
  </form>;
}

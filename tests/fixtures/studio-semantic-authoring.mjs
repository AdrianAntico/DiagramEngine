const stormGroups=["Water operations",["Intake circuit",1],["Quality station",1]];
const stormNodes=[
  ["Rain gauge",2],["Tide gauge",2],["Intake gateway",2],["Pump relay",2],["Holding basin",2],
  ["Sample desk",3],["Turbidity probe",3],["Conductivity probe",3],["Review gate",3],
  ["Water ledger",1],["Alert panel",1],["Operations archive",1],
];
const stormLinks=[
  ["Rain gauge","Intake gateway","Rain gauge sends readings to Intake gateway."],
  ["Tide gauge","Intake gateway","Tide gauge sends readings to Intake gateway."],
  ["Intake gateway","Pump relay","Intake gateway sends commands to Pump relay."],
  ["Pump relay","Holding basin","Pump relay directs flow to Holding basin."],
  ["Holding basin","Sample desk","Holding basin supplies samples to Sample desk."],
  ["Sample desk","Turbidity probe","Sample desk sends a sample to Turbidity probe."],
  ["Sample desk","Conductivity probe","Sample desk sends a sample to Conductivity probe."],
  ["Turbidity probe","Review gate","Turbidity probe sends a reading to Review gate."],
  ["Conductivity probe","Review gate","Conductivity probe sends a reading to Review gate."],
  ["Review gate","Water ledger","Review gate forwards the decision to Water ledger."],
  ["Review gate","Alert panel","Review gate sends an alert to Alert panel."],
  ["Water ledger","Operations archive","Water ledger forwards approved results to Operations archive."],
  ["Alert panel","Operations archive","The notice path carries a copy from Alert panel to Operations archive."],
];
const storm={
  id:"stormwater-15",
  request:[
    'Create a technical architecture titled "Stormwater review". Use exactly 12 components, exactly 3 groups, and exactly 13 directed connections.',
    "Water operations contains the Intake circuit and Quality station groups.",
    "The Intake circuit contains Rain gauge, Tide gauge, Intake gateway, Pump relay, and Holding basin.",
    "The Quality station contains Sample desk, Turbidity probe, Conductivity probe, and Review gate.",
    "Water ledger, Alert panel, and Operations archive are directly in Water operations.",
    ...stormLinks.map(([, ,sentence])=>sentence),
  ].join("\n"),
  inventory:{groups:stormGroups,nodes:stormNodes,direction:"TB"},
  links:stormLinks,
};

function groupedWorkflow(id,title,stations) {
  const groups=stations.map(([area])=>area);
  const nodes=stations.flatMap(([,names],i)=>names.map(name=>[name,i+1]));
  const links=stations.flatMap(([,names])=>names.slice(1).map((name,i)=>[names[i],name,i===0 ?
    `A hand-off enters ${name} from ${names[i]}.` : `${names[i]} feeds ${name}.`]));
  for (let i=1;i<stations.length;i++) {
    const from=stations[i-1][1].at(-1), to=stations[i][1][0];
    links.push([from,to,`${from} → ${to}.`]);
  }
  return {
    id,
    request:[
      `Build a technical diagram titled "${title}". Include exactly ${nodes.length} components, exactly ${groups.length} groups, and exactly ${links.length} directed connections.`,
      ...stations.map(([area,names])=>`Put ${names.join(", ")} inside ${area}.`),
      ...links.map(([, ,sentence])=>sentence),
    ].join("\n"),
    inventory:{groups,nodes,direction:"TB"},
    links,
  };
}

export const semanticAuthoring = [storm,
  groupedWorkflow("satellite-38","Satellite telemetry hand-off",[
    ["Space Segment",["Polar receiver","Mirror array","Beacon chain","Solar bus","Time source","Heading sensor","Boresight","Range gate"]],
    ["Downlink",["Rain fallback","RF duplexer","Frame filter","Symbol recovery","Parity check","Time aligner","Feed splitter","Session bridge","Packet sink"]],
    ["Telemetry Core",["Input spool","Header scan","Clock repair","Orbit lookup","Track merge","Priority gate","Stream sorter","Load valve","Alert bus"]],
    ["Ground Operations",["Morning desk","Shift board","Orbit desk","Mission log","Signal watch","Health panel","Incident desk","Archive vault"]],
  ]),
  groupedWorkflow("analysis-84","Observatory science pipeline",[
    ["Optical Sensors",["Widecam","Narrowcam","Starcam","Flat lamp","Dark pad","Optical tap","Band wheel","Offset coil","Pupil stop","Sync beam","Clock tap","Wave guide","Servo tab","Focus grid","Power tap","Buffer rail"]],
    ["Data Acquisition",["Capture port","Frame pipe","Phase tag","Strobe lane","Sync stamp","Flip latch","Offset trim","Pixel mask","Row scan","Bias well","Pulse meter","Focus scan","Band map","Tile box","Capture log"]],
    ["Quality Analysis",["Guard ring","Model fit","Noise cut","Fit score","Shape scan","Flux check","Aging gate","Dead map","Signal span","Phase drift","Cadence test","Track cut","Pixel rate","Mask patch","Shift flag","Pass ledger"]],
    ["Astronomy Processing",["Orbit prep","Light fit","Trend strip","Depth gate","Rate merge","Event join","Curve stack","Delta fit","Halo map","Event gate","Ridge scan","Flash key","Peak map","Pupil map","Noise gate","Orbit key"]],
    ["Open Science",["Batch gate","Part catalog","Index hash","Draft seal","Site record","Plot index","Rule audit","Science portal","Grid push","Time sheet","Panel list","Trace lane","Final look","Object store","Cold vault","Audit receipt"]],
  ]),
];

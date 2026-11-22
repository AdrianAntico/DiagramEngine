// Frozen prose and independent graph expectations. Only request is sent to the provider.
const group=(name,contents,parent=null)=>({name,contents,parent});
const sets=(...items)=>items;
const smallGroups=sets(
  group("Entry",["Edge gateway","Customer portal","Partner webhook","Public API","Tenant directory"]),
  group("Services",["Intake service","Rate controller","Event bus","Matching service","Policy service","Dispatch service"]),
  group("Storage",["Request ledger","Profile store","Object archive","Replay index","Queue store"]),
  group("Operations",["Retry worker","Audit collector","Incident desk","Metrics hub","Status page"]),
);
const smallLinks=[
  ["Customer portal","Edge gateway"],["Partner webhook","Edge gateway"],["Edge gateway","Public API"],
  ["Public API","Tenant directory"],["Public API","Intake service"],["Tenant directory","Policy service"],
  ["Intake service","Rate controller"],["Rate controller","Event bus"],["Event bus","Matching service"],
  ["Event bus","Audit collector"],["Matching service","Profile store"],["Matching service","Dispatch service"],
  ["Policy service","Dispatch service"],["Dispatch service","Queue store"],["Queue store","Retry worker"],
  ["Retry worker","Replay index"],["Replay index","Matching service"],["Intake service","Request ledger"],
  ["Matching service","Object archive"],["Audit collector","Object archive"],["Audit collector","Metrics hub"],
  ["Metrics hub","Status page"],["Metrics hub","Incident desk"],["Incident desk","Dispatch service"],
];
const small={
  id:"partner-orders-25",
  request:[
    'Draw an editable service map titled "Partner orders". Include exactly 21 components, exactly 4 groups and exactly 24 directed connections.',
    "Entry contains Edge gateway, Customer portal, Partner webhook, Public API and Tenant directory.",
    "Services contains Intake service, Rate controller, Event bus, Matching service, Policy service and Dispatch service.",
    "Storage contains Request ledger, Profile store, Object archive, Replay index and Queue store.",
    "Operations contains Retry worker, Audit collector, Incident desk, Metrics hub and Status page.",
    "The Customer portal and Partner webhook both submit requests to Edge gateway. Edge gateway forwards requests to Public API.",
    "Public API sends the lookup to Tenant directory and the order to Intake service. Tenant directory supplies tenant data to Policy service.",
    "Intake service sends orders to Rate controller and writes receipt records to Request ledger. Rate controller forwards admitted orders to Event bus.",
    "Event bus publishes to Matching service and Audit collector. Matching service sends lookup data to Profile store, results to Object archive and matched orders to Dispatch service.",
    "Policy service sends its decision to Dispatch service. Dispatch service writes pending work to Queue store. Retry worker receives its work from Queue store.",
    "Retry worker writes to Replay index. Replay index feeds Matching service. Audit collector publishes to Object archive and Metrics hub.",
    "Metrics hub sends service status to Status page and incident evidence to Incident desk. Incident desk sends the final release decision to Dispatch service.",
  ].join("\n"),
  groups:smallGroups, links:smallLinks,
};

const riverGroups=sets(
  group("Observation",["Rain mast","Snow station","River gauge","Reservoir meter","Wind mast","Field camera","Site registry","Field gateway","Sensor queue"]),
  group("Preparation",["Reading decoder","Clock check","Station join","Unit converter","Gap screen","Quality flags","Clean readings","History writer","Weather join"]),
  group("Forecast",["Basin model","Runoff model","Stage model","Flood check","Rain scenario","Snow scenario","Uncertainty bands","Run catalog","Forecast store"]),
  group("Review",["Review desk","Operator notes","Map viewer","Threshold list","Quality viewer","Release gate","Review log","Escalation desk","Change journal"]),
  group("Delivery",["Alert broker","Crew dispatch","County feed","Public bulletin","Daily export","Archive service","Notification log","Service monitor","Status board"]),
);
const riverLinks=[
  ["Rain mast","Field gateway"],["Snow station","Field gateway"],["River gauge","Field gateway"],
  ["Reservoir meter","Field gateway"],["Wind mast","Field gateway"],["Field camera","Field gateway"],
  ["Site registry","Field gateway"],["Field gateway","Sensor queue"],["Sensor queue","Reading decoder"],
  ["Reading decoder","Clock check"],["Clock check","Station join"],["Station join","Unit converter"],
  ["Unit converter","Gap screen"],["Gap screen","Quality flags"],["Quality flags","Clean readings"],
  ["Clean readings","History writer"],["Clean readings","Weather join"],["Weather join","Basin model"],
  ["Basin model","Runoff model"],["Rain scenario","Runoff model"],["Snow scenario","Runoff model"],
  ["Runoff model","Stage model"],["Stage model","Flood check"],["Flood check","Uncertainty bands"],
  ["Uncertainty bands","Run catalog"],["Run catalog","Forecast store"],["Forecast store","Review desk"],
  ["Forecast store","Map viewer"],["Review desk","Operator notes"],["Threshold list","Review desk"],
  ["Quality flags","Quality viewer"],["Quality viewer","Review desk"],["Operator notes","Release gate"],
  ["Release gate","Review log"],["Review log","Change journal"],["Review desk","Escalation desk"],
  ["Escalation desk","Alert broker"],["Release gate","Alert broker"],["Alert broker","Crew dispatch"],
  ["Alert broker","County feed"],["Alert broker","Public bulletin"],["Alert broker","Notification log"],
  ["Forecast store","Daily export"],["Daily export","Archive service"],["Notification log","Archive service"],
  ["Alert broker","Service monitor"],["Service monitor","Status board"],
];
const river={
  id:"river-warning-50",
  request:[
    'Draw a native diagram titled "River warning". Include exactly 45 components, exactly 5 groups and exactly 47 directed connections.',
    "Observation contains Rain mast, Snow station, River gauge, Reservoir meter, Wind mast, Field camera, Site registry, Field gateway and Sensor queue.",
    "Preparation contains Reading decoder, Clock check, Station join, Unit converter, Gap screen, Quality flags, Clean readings, History writer and Weather join.",
    "Forecast contains Basin model, Runoff model, Stage model, Flood check, Rain scenario, Snow scenario, Uncertainty bands, Run catalog and Forecast store.",
    "Review contains Review desk, Operator notes, Map viewer, Threshold list, Quality viewer, Release gate, Review log, Escalation desk and Change journal.",
    "Delivery contains Alert broker, Crew dispatch, County feed, Public bulletin, Daily export, Archive service, Notification log, Service monitor and Status board.",
    "Rain mast, Snow station, River gauge, Reservoir meter, Wind mast, Field camera and Site registry each feed Field gateway. Field gateway sends observations to Sensor queue. Sensor queue feeds Reading decoder.",
    "From Reading decoder, the processing order is Clock check, Station join, Unit converter, Gap screen, Quality flags and Clean readings. Connect every consecutive pair in that chain. Clean readings sends output to both History writer and Weather join. Weather join feeds Basin model.",
    "Basin model, Rain scenario and Snow scenario are separate inputs to Runoff model. From Runoff model the consecutive steps are Stage model, Flood check, Uncertainty bands, Run catalog and Forecast store.",
    "Forecast store supplies Review desk, Map viewer and Daily export. Review desk sends its findings to Operator notes and Escalation desk. Threshold list feeds Review desk. Quality flags is the input to Quality viewer, which sends a report to Review desk.",
    "Operator notes feeds Release gate; Release gate writes to Review log and sends approved warnings to Alert broker. Review log feeds Change journal. Escalation desk also sends to Alert broker.",
    "Alert broker sends separately to Crew dispatch, County feed, Public bulletin, Notification log and Service monitor. Daily export and Notification log feed Archive service. Service monitor feeds Status board.",
  ].join("\n"),
  groups:riverGroups, links:riverLinks,
};

const orbitGroups=sets(
  group("Tracking",["Orbit clock","Pass table","Azimuth drive","Elevation drive","Primary dish","Signal lock","Tracking log","Blind spot map","Track archive"]),
  group("Acquisition",["Band switch","Warm amplifier","Cold amplifier","Antenna combiner","Signal filter","Clock monitor","Sample trigger","Digitizer rack","Raw frame store"]),
  group("Calibration",["Flat lamp","Dark sampler","Shutter check","Lamp monitor","Bias estimate","Gain estimate","Offset table","Correction record","Calibration store"]),
  group("Spectra",["Band reader","Line baseline","Line splitter","Continuum fit","Peak finder","Line registry","Ratio estimate","Spectrum index","Spectrum store"]),
  group("Imaging",["Frame reader","Tile extract","Noise screen","Image registration","Mosaic builder","Mask service","Star scorer","Sky catalog","Mosaic store"]),
  group("Timing",["Pulse receiver","Pulse filter","Phase fold","Phase bins","Transit fit","Orbit fit","Residual check","Timing index","Timing store"]),
  group("Photometry",["Flux reader","Aperture fit","Sky estimate","Filter curve","Flux calibration","Magnitude fit","Error model","Flux catalog","Flux store"]),
  group("Science",["Survey selector","Discovery screen","Analyst queue","Candidate board","Reference catalog","Consistency check","Evidence pack","Science log","Science store"]),
  group("Publication",["Release queue","Plot compositor","Tile exporter","Data manifest","Paper draft","Caption review","Release log","Public archive","Archive index"]),
  group("Support",["Power monitor","Chiller check","Pump logs","Site alerts","Maintenance desk","Parts registry","Shift roster","Service log","Support store"]),
);
const chains=(groups)=>groups.flatMap(({contents})=>contents.slice(1).map((name,i)=>[contents[i],name]));
const originLinks=[
  ["Track archive","Band switch"],["Raw frame store","Flat lamp"],["Calibration store","Band reader"],
  ["Spectrum store","Frame reader"],["Mosaic store","Pulse receiver"],["Timing store","Flux reader"],
  ["Flux store","Survey selector"],["Science store","Release queue"],["Support store","Maintenance desk"],
];
const orbit={
  id:"orbit-science-100",
  request:[
    'Draw an editable operations diagram titled "Orbit survey". Include exactly 90 components, exactly 10 groups and exactly 89 directed links.',
    "Each named group below is an operating line. Place its nine members in that group. Each list is also a directed operating sequence, from the first member to the last. Connect every member to its next member in that same group, one link per consecutive pair.",
    ...orbitGroups.map(({name,contents})=>name+" contains "+contents.join(", ")+"."),
    ...originLinks.map(([from,to])=>from+" sends its output to "+to+"."),
  ].join("\n"),
  groups:orbitGroups, links:[...chains(orbitGroups),...originLinks],
};

const transitGroups=["Birch","Cedar","Dale","Elm","Firth","Grove","Hill","Iris","Juniper","Kite",
  "Lake","Moor","North","Orchard","Park","Quarry","Ridge","Shore","Tarn","Vale"]
  .map(name=>group(name+" terminal",["Arrival","Reader","Gate","Platform","Transfer","Exit check","Exit","Alerts","Log"]
    .map(role=>name+" "+role)));
const terminalLinks=transitGroups.slice(1).map(({contents},i)=>[transitGroups[i].contents[6],contents[0]]);
const transit={
  id:"transit-network-200",
  request:[
    'Draw a native terminal diagram titled "Regional transit". Include exactly 180 components, exactly 20 groups and exactly 179 directed links.',
    "Each station line lists its ordered inspection and reporting workflow, with a directed connection from each listed member to the next within the same station.",
    ...transitGroups.map(({name,contents})=>name+" contains "+contents.join(", ")+"."),
    ...terminalLinks.map(([from,to])=>from+" forwards transfer records to "+to+"."),
  ].join("\n"),
  groups:transitGroups,links:[...chains(transitGroups),...terminalLinks],
};

export const studioLiveAuthoring=Object.freeze([small,river,orbit,transit]);

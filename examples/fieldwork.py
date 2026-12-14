"""Ten editable diagrams. Run python examples/fieldwork.py output-directory."""
from pathlib import Path
import sys
from diagramengine import (Diagram, Node, Edge, NodeParams, NodeStyleParams,
                           EdgeStyleParams, ThemeParams, Export, Save)

# Each tier is one column. Connections use zero-based node indices in reading order.
CASES = {
    "dispatch": ("Where does an urgent call go?", "hud",
        ["Incoming call", "Triage", "Ambulance|Nurse line|Clinic", "Follow-up"],
        [(0,1),(1,2,"Critical"),(1,3,"Advice"),(1,4,"Routine"),(3,5),(4,5)]),
    "harbour": ("From container ship to inland depot", "executive",
        ["Berth 01|Berth 02", "Customs", "Rail terminal|Truck gate", "East depot|West depot"],
        [(0,2),(1,2),(2,3),(2,4),(3,5),(4,6)]),
    "backbone": ("Which links survive a cut?", "neon",
        ["West fibre|West radio","Router A|Router B","Hub 1|Hub 2","Metro ring"],
        [(0,2),(1,3),(2,4),(3,5),(2,5,"Standby"),(3,4),(4,6),(5,6)]),
    "water": ("From reservoir to tap", "scientific",
        ["River|Reservoir","Intake","Filter A|Filter B","UV treatment","Distribution"],
        [(0,2),(1,2),(2,3),(2,4),(3,5),(4,5),(5,6)]),
    "observatory": ("Which signals reach the archive?", "holographic",
        ["Optical|Radio|Infrared","Calibration","Artifact check","Archive|Inspect"],
        [(0,3),(1,3),(2,3),(3,4),(4,5,"Clear"),(4,6,"Flagged")]),
    "editorial": ("Who signs off on a story?", "paper",
        ["Reporter|Photo desk","Editor","Fact check|Legal review","Publish"],
        [(0,2),(1,2),(2,3),(2,4),(3,5),(4,5)]),
    "routing": ("One purchase, two ledgers", "ink",
        ["Checkout","Order log","Inventory|Payments","Reserve stock|Settle funds","Receipt"],
        [(0,1),(1,2),(1,3),(2,4),(3,5),(4,6),(5,6)]),
    "studio": ("Who owns the next cut?", "glassmorphism",
        ["Producer","Art director|Sound lead","Lighting|Animation|Mixing|Foley"],
        [(0,1),(0,2),(1,3),(1,4),(2,5),(2,6)]),
    "weather": ("When does a flood warning fire?", "minimal-technical",
        ["Gauge|Radar","Runoff model","Risk review","Watch|Warn|Stand down"],
        [(0,2),(1,2),(2,3),(3,4),(3,5),(3,6)]),
    "power": ("Where can the microgrid send power?", "isometric",
        ["Wind|Solar|Battery","Inverter","Local bus","Hospital|Homes|Grid export"],
        [(0,3),(1,3),(2,3),(3,4),(4,5),(4,6),(4,7)]),
}


def draw(key):
    title, mode, tiers, links = CASES[key]
    dark = mode in {"ink", "neon", "hud", "holographic"}
    palette = ("#57D9FF", "#B8A6FF", "#FFBA74", "#52E3BB", "#FFA1C4") if dark else (
        "#145397", "#6D42A9", "#A13F1D", "#006852", "#9D245B")
    nodes, colours = [], []
    for column, tier in enumerate(tiers):
        labels = tier.split("|")
        for row, label in enumerate(labels):
            colour = palette[(column + row) % len(palette)]
            shape = ("database" if label in {"Archive","Order log","Battery","Reservoir"}
                     else "diamond" if label in {"Triage","Risk review"}
                     else "terminator" if column in {0,len(tiers)-1} else "roundrect")
            nodes.append(Node(str(len(nodes)), label,
                NodeParams=NodeParams(x=column*330, y=230+(row-(len(labels)-1)/2)*148,
                                      shape=shape, width=196, height=108 if shape=="diamond" else 76),
                NodeStyleParams=NodeStyleParams(fill="#10223B" if dark else "#FFFFFF",
                    color=colour, border_color=colour, border_width=2, font_size=17,
                    font_weight=700, glow_color=colour if dark else None, glow_radius=9 if dark else 0)))
            colours.append(colour)
    edges = [Edge(f"route{i}", str(a), str(b), text[0] if text else "",
                  EdgeStyleParams=EdgeStyleParams(color=colours[b], width=2.5, font_size=14))
             for i,(a,b,*text) in enumerate(links)]
    return Diagram(nodes, edges, id=key, title=title, ThemeParams=ThemeParams(mode=mode))


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv)>1 else "fieldwork")
    out.mkdir(exist_ok=True, parents=True)
    for key in CASES:
        model = draw(key)
        Save(model, out / f"{key}.diagram.json")
        Export(model, out / f"{key}-reader.html", mode="reader")

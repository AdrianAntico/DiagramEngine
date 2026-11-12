# Professional diagram gallery

Every image shows an actual DiagramEngine print preview from an installed R or Python package. The examples are illustrative prepared structures. The scientific diagram depicts a hypothesis supplied by the author.

Run either [Python](../examples/professional-gallery.py) or [R](../examples/professional-gallery.R) with an output directory. The program writes the editable native JSON, author HTML, reader HTML and editable PowerPoint for all eight diagrams. Template creation requires Node.js 18+ through the existing local kernel. The exported HTML runs in a browser with bundled assets.

Open the author HTML to edit the diagram. For print, use **Print / PDF**, choose paper and orientation, then choose **Print / Save as PDF**. The preview fits the entire diagram to one page, independent of the current canvas zoom, and retains text and SVG geometry. Very dense diagrams may require landscape paper or several smaller diagrams for legibility. Keep the editable JSON or PowerPoint for revisions.

- [Executive release decision](#executive-process)
- [Cross-functional purchase approval](#cross-functional-bpmn)
- [Cloud deployment architecture](#software-architecture)
- [Order fulfillment data model](#database-erd)
- [Release workflow classes](#class-uml)
- [Operations organization](#organization)
- [Scientific relationship hypothesis](#scientific-relationships)
- [Customer retention strategy](#strategy-map)

<a id="executive-process"></a>

## Executive release decision

Use `Template("release")` as the starting point. Review the approval branch and change a decision label.

![Executive release decision](images/professional-gallery/executive-process.png)

<a id="cross-functional-bpmn"></a>

## Cross-functional purchase approval

Use `Template("purchase-approval")` as the starting point. Move tasks within the requester, finance and procurement lanes.

![Cross-functional purchase approval](images/professional-gallery/cross-functional-bpmn.png)

<a id="software-architecture"></a>

## Cloud deployment architecture

Use `Template("cloud")` as the starting point. Inspect nested zones and their declared service connections.

![Cloud deployment architecture](images/professional-gallery/software-architecture.png)

<a id="database-erd"></a>

## Order fulfillment data model

Use `Template("order-erd")` as the starting point. Edit an entity compartment or inspect its named endpoint.

![Order fulfillment data model](images/professional-gallery/database-erd.png)

<a id="class-uml"></a>

## Release workflow classes

Use `Template("release-uml")` as the starting point. Change a literal operation signature in the class inspector.

![Release workflow classes](images/professional-gallery/class-uml.png)

<a id="organization"></a>

## Operations organization

Use `Template("organization")` as the starting point. Rearrange reporting lines and retain explicit connections.

![Operations organization](images/professional-gallery/organization.png)

<a id="scientific-relationships"></a>

## Scientific relationship hypothesis

Use `Template("causal-hypothesis")` as the starting point. Inspect supplied relationships and their named attachments.

![Scientific relationship hypothesis](images/professional-gallery/scientific-relationships.png)

<a id="strategy-map"></a>

## Customer retention strategy

Use `Template("strategy-map")` as the starting point. Revise the goal and its three outcome measures.

![Customer retention strategy](images/professional-gallery/strategy-map.png)

## Full 20-step release approval

Run the [Python](../examples/release-approval-process.py) or [R](../examples/release-approval-process.R) example to create four phases, 20 steps and 19 explicitly attached connectors. In author mode, select **Check dependencies** and use **Change shape** to turn the step into a document. Undo restores the original shape. The connections and the positions of all other steps stay intact.

![20-step release approval in the installed print preview](images/professional-gallery/release-approval.png)


## Multi-page fulfillment design

Run the [Python](../examples/document-and-component.py) or [R](../examples/document-and-component.R) example to build the ERD and BPMN workflow in one editable document. Use the page selector to switch between them. The example writes native JSON, interactive HTML, and a two-slide editable PowerPoint deck. [Document export requirements](DOCUMENTS.md)

![BPMN page of the installed multi-page document](images/professional-gallery/document-bpmn.png)

## Reusable release evidence card

The same example saves a native component and inserts it twice with separate identities. Edit a label or style on either copy independently. Save the component in a folder that the editor's **Components** panel can browse.

![Two editable copies of a native component in the installed R editor](images/professional-gallery/component-board.png)

library(DiagramEngine)
step <- function(id,label,x,kind,config=NULL) Node(id,label,
  NodeParams=NodeParams(x=x,y=66,width=70,height=70,shape="ellipse",parent="lane"),
  NodeContentParams=NodeContentParams(kind=kind),BpmnParams=config)
nodes <- list(Node("lane","Operations",
  NodeParams=NodeParams(x=20,y=20,width=560,height=210,shape="group"),
  BpmnParams=BpmnParams(role="lane")),
  step("start","Requested",45,"bpmn-start"),
  step("wait","Review window",220,"bpmn-timer-catch",BpmnParams(duration="PT15M")),
  step("end","Escalate",405,"bpmn-end"))
edges <- list(Edge("begin","start","wait",EdgeParams=EdgeParams(routing="orthogonal")),
              Edge("release","wait","end",EdgeParams=EdgeParams(routing="orthogonal")))
before <- Diagram(nodes,edges,id="review-window",title="Escalate after the review window")
after <- Update(before,"wait",BpmnParams=BpmnParams(duration="PT45M"))
stopifnot(ValidateBpmn(after)$sequenceFlows==2L,identical(before$edges,after$edges),
          before$nodes[[3]]$metadata$bpmn$timerDuration=="PT15M")
stopifnot(inherits(try(Update(before,"wait",BpmnParams=BpmnParams(duration="PT0S")),silent=TRUE),"try-error"))
out <- Sys.getenv("DIAGRAMENGINE_EVIDENCE",unset=tempdir())
native <- file.path(out,"timer.json")
bpmn <- file.path(out,"timer.bpmn")
Save(after,native)
Export(after,bpmn)
Export(after,file.path(out,"timer.html"))
Export(after,file.path(out,"timer.pptx"))
saved <- Open(native)
scope <- new.env()
eval(parse(text=Code(saved,"r")),envir=scope)
stopifnot(isTRUE(all.equal(saved,after,tolerance=0)),
          isTRUE(all.equal(saved,scope$diagram,tolerance=0)),
          Import(bpmn)$nodes[[3]]$metadata$bpmn$timerDuration=="PT45M")
cat("Typed BPMN construction and edit, literal timer exchange, and exact native/code reopen passed\n")

library(DiagramEngine)
# Explicit captions enlarge only the export canvas, never the canonical geometry.
d <- Diagram(list(Node('g',NodeParams=NodeParams(shape='group',x=-70,y=40,width=550,height=200)),Node(1,NodeParams=NodeParams(parent='g',x=20,y=50)),Node('1',NodeParams=NodeParams(parent='g',x=300,y=50))),list(Edge('caption',1,'1','Supplied \u03bb label\nSecond line',EdgeParams=EdgeParams(label_offset_x=-1200,label_offset_y=800))),metadata=list(ulp=1+2^-52,quantity='1.0000000000000002'))
before <- serialize(d,NULL)
folder <- Sys.getenv('DIAGRAMENGINE_EVIDENCE');stopifnot(nzchar(folder),dir.exists(folder))
f <- file.path(folder,'r-captions.pptx');Export(d,f)
stopifnot(identical(before,serialize(d,NULL)))
restored <- Open(sub('pptx$','diagram.json',f));stopifnot(isTRUE(all.equal(d,restored,tolerance=0,check.attributes=FALSE)))
for(mode in c('concise','complete')){e <- new.env();eval(parse(text=Code(d,mode=mode)),e);stopifnot(isTRUE(all.equal(e$diagram,d,tolerance=0,check.attributes=FALSE)))}
far <- Update(d,'caption',kind='edge',EdgeParams=EdgeParams(label_offset_x=6000))
stopifnot(tryCatch({Export(far,file.path(folder,'too-large.pptx'));FALSE},error=function(e)grepl('including captions',conditionMessage(e),fixed=TRUE)))
cat('5 R export4 invariant checks passed\n')

border_file <- file.path(folder,'r-borders.pptx')
border_doc <- Diagram(list(Node('plain',NodeStyleParams=NodeStyleParams(border_width=0)),
                           Node('framed',NodeStyleParams=NodeStyleParams(border_width=2))))
Export(border_doc,border_file)
member <- unz(border_file,'ppt/slides/slide1.xml','rb')
xml <- paste(readLines(member,warn=FALSE),collapse='')
close(member)
stopifnot(grepl('<a:ln><a:noFill/></a:ln>',xml,fixed=TRUE),
          grepl('<a:ln w="19050"><a:solidFill>',xml,fixed=TRUE))

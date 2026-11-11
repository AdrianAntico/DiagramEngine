library(DiagramEngine)
count <- 0L
check <- function(x){stopifnot(isTRUE(x));count <<- count+1L}
d <- Diagram(list(Node('a','',NodeParams=NodeParams(x=0,y=0),NodeStyleParams=NodeStyleParams(fill='#ffffff')),Node('b','label',metadata=list(ulp=1+2^-52,object=structure(list(),names=character()),array=list()))),list(Edge('e','a','b','caption',EdgeParams=EdgeParams(label_offset_x=13.25,label_offset_y=-7.5))),ThemeParams=ThemeParams(mode='ink'))
for(mode in c('concise','complete')){e <- new.env();eval(parse(text=Code(d,mode=mode)),e);check(isTRUE(all.equal(e$diagram,d,tolerance=0,check.attributes=FALSE)))}
check(nchar(Code(d))<nchar(Code(d,mode='complete')));check(!grepl('ImageParams',Code(d)));check(grepl('fill = "#ffffff"',Code(d),fixed=TRUE))
old <- d;old$version <- 2L;for(i in seq_along(old$edges)){old$edges[[i]]$EdgeParams$label_offset_x <- NULL;old$edges[[i]]$EdgeParams$label_offset_y <- NULL;old$edges[[i]]$EdgeParams$waypoints <- NULL};expected <- d;expected$edges[[1]]$EdgeParams$label_offset_x <- 0;expected$edges[[1]]$EdgeParams$label_offset_y <- 0
before <- serialize(old,NULL);check(isTRUE(all.equal(Open(old),expected,tolerance=0,check.attributes=FALSE)));check(identical(before,serialize(old,NULL)))
check(tryCatch({Code(d,mode='typo');FALSE},error=function(e)grepl('DIAGRAMENGINE',conditionMessage(e))))
cat(count,'R codegen3 assertions passed\n')

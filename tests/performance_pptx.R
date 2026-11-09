# Guards for optimized validation, targeted edits and exact serialization.
library(DiagramEngine)
count <- 0L
check <- function(x){stopifnot(isTRUE(x));count <<- count+1L}
refuse <- function(expr){ok <- tryCatch({force(expr);FALSE},error=function(e)grepl('DIAGRAMENGINE',conditionMessage(e)));check(ok)}
d <- Diagram(list(Node('a',metadata=list(ulp=1+2^-52,empty=structure(list(),names=character()),array=list())),Node('b')),list(Edge('e','a','b')),id='optimized')
before <- serialize(d,NULL);z <- Update(d,'a',label='changed');check(identical(serialize(d,NULL),before));check(identical(z$edges,d$edges));check(identical(z$nodes[[2]],d$nodes[[2]]));check(identical(z$nodes[[1]]$metadata,d$nodes[[1]]$metadata))
bad <- d;bad$nodes[[2]]$NodeStyleParams$border_width <- -1;refuse(Update(bad,'a',label='x'))
bad <- d;bad$edges[[1]]$target <- 'missing';refuse(Update(bad,'a',label='x'))
bad <- d;bad$nodes[[1]]$NodeParams$parent <- 'a';refuse(Update(bad,'b',label='x'))
bad <- d;bad$nodes[[1]]$NodeStyleParams <- NULL;refuse(Open(bad))
refuse(Update(d,'a',label=TRUE));refuse(Update(d,'a',metadata=list(1,2)));refuse(Update(d,'a',NodeParams=NodeParams(parent='a')))
t <- tempfile(fileext='.json');Save(z,t);r <- Open(t);check(isTRUE(all.equal(z,r,tolerance=0,check.attributes=FALSE)));check(identical(writeBin(z$nodes[[1]]$metadata$ulp,raw(),size=8),writeBin(r$nodes[[1]]$metadata$ulp,raw(),size=8)))
# The string cache must never conflate a Unicode string with its printed escape.
x <- Diagram(title='\u03bb',metadata=list(unicode='\u03bb',literal='<U+03BB>'));Save(x,t);check(identical(Open(t)$metadata,x$metadata))
if(requireNamespace('zip',quietly=TRUE)){
 previous <- getwd();setwd(tempdir());Export(z,'diagramengine-relative-test.pptx');check(file.exists('diagramengine-relative-test.pptx'));check(file.exists('diagramengine-relative-test.diagram.json'));setwd(previous)
 f <- tempfile(fileext='.pptx');Export(z,f);names <- unzip(f,list=TRUE)$Name;check('ppt/slides/slide1.xml' %in% names);check('customXml/item1.xml' %in% names)
 refuse(Export(Diagram(list(Node('a',paste0('bad',intToUtf8(1))))),f))
 refuse(Export(Diagram(list(Node('a',NodeParams=NodeParams(shape='image'),ImageParams=ImageParams(src='https://example.com/x.png')))),f))
}
cat(count,'R optimization and PPTX assertions passed\n')

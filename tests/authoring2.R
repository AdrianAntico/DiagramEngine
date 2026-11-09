library(DiagramEngine)
count <- 0L
check <- function(value){stopifnot(isTRUE(value));count <<- count+1L}
d <- Diagram(list(Node('a',metadata=list(value=1+2^-52),NodeStyleParams=NodeStyleParams(radius=22))),ThemeParams=ThemeParams(node_background='#123456',selection_color='#abcdef'),LayoutParams=LayoutParams(fit_groups=FALSE,padding=36,header=48),EditorParams=EditorParams(palette=FALSE,grid_visible=FALSE,guides=FALSE))
check(d$version==2);check(d$nodes[[1]]$NodeStyleParams$radius==22)
check(isTRUE(all.equal(Open(d),d,tolerance=0)))
e <- new.env();eval(parse(text=Code(d)),e);check(isTRUE(all.equal(e$diagram,d,tolerance=0)))
check('radius' %in% names(Discover('NodeStyleParams')[[1]]))
old <- Diagram(list(Node('a')));expected <- old;old$version <- 1
old$nodes[[1]]$NodeStyleParams$radius <- NULL
for(name in c('node_background','selection_color'))old$ThemeParams[name] <- NULL
for(name in c('fit_groups','padding','header'))old$LayoutParams[name] <- NULL
for(name in c('palette','grid_visible','guides'))old$EditorParams[name] <- NULL
before <- serialize(old,NULL);check(isTRUE(all.equal(Open(old),expected,tolerance=0)));check(identical(before,serialize(old,NULL)))
cat(count,'authoring 2 R assertions passed\n')

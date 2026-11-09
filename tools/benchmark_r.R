library(DiagramEngine)
args <- commandArgs(TRUE); out <- args[1]
t <- system.time({ns <- lapply(1:1000,function(i)Node(paste0('n',i),paste('Node',i),metadata=list(value=1.0000000000000002,signed='-0'))); es <- lapply(1:999,function(i)Edge(paste0('e',i),paste0('n',i),paste0('n',i+1)));d <- Diagram(ns,es,id='benchmark')})[['elapsed']]
Rprof(file.path(out,'profile.out'),interval=.01)
h <- system.time(Export(d,file.path(out,'diagram.html')))[['elapsed']]
u <- system.time({z <- d;for(i in 1:20)z <- Update(z,target='n500',label=paste('Updated',i))})[['elapsed']]
Rprof(NULL)
Save(d,file.path(out,'diagram.json'))
writeLines(jsonlite::toJSON(list(construct=t,html=h,updates20=u),auto_unbox=TRUE),file.path(out,'timing.json'))
print(summaryRprof(file.path(out,'profile.out'))$by.total[1:15,]);print(c(construct=t,html=h,updates20=u))

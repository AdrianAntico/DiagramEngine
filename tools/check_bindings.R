options(warn=1)
a <- commandArgs(TRUE);.libPaths(c(a[[1]],.libPaths()));library(DiagramEngine)
records <- list()
for(file in list.files(file.path(a[[2]],"R"),full.names=TRUE))for(expr in parse(file)){
 if(is.call(expr)&&identical(expr[[1]],as.name("<-"))&&is.symbol(expr[[2]])&&is.call(expr[[3]])&&identical(expr[[3]][[1]],as.name("function"))){
  name <- as.character(expr[[2]]);installed <- get(name,asNamespace("DiagramEngine"));expected <- expr[[3]]
  formal <- identical(paste(deparse(expected[[2]]),collapse=""),paste(deparse(formals(installed)),collapse=""))
  body <- identical(paste(deparse(expected[[3]]),collapse=""),paste(deparse(body(installed)),collapse=""))
  if(!formal||!body)stop(paste("Installed R binding mismatch",name))
  records[[name]] <- list(formals=formal,body=body)
 }
}
jsonlite::write_json(list(functions=records,count=length(records),public=sort(getNamespaceExports("DiagramEngine")),scope="Direct function definitions: normalized deparse body and formals; shared schema/assets checked separately"),a[[3]],pretty=TRUE,auto_unbox=TRUE)
cat(length(records),"R body/formal bindings passed\n")

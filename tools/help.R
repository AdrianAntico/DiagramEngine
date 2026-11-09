args <- commandArgs(TRUE)
.libPaths(c(args[[1]],.libPaths()))
library(DiagramEngine)
for(name in getNamespaceExports("DiagramEngine")) {
 fn <- getExportedValue("DiagramEngine",name)
 usage <- paste(deparse(args(fn),width.cutoff=500),collapse="\n")
 usage <- sub("^function ",paste0(name,""),usage);usage <- sub("\\nNULL$","",usage)
 entries <- names(formals(fn))
 text <- paste0("\\name{",name,"}\n\\alias{",name,"}\n\\title{",name," diagram authoring operation}\n\\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}\n\\usage{",usage,"}\n\\arguments{\n",paste(vapply(entries,function(k)paste0("\\item{",k,"}{",if(k=="document")"Validated native Diagram value." else if(k=="target")"Exact typed identity of the node or edge to edit or inspect." else if(k=="kind")"Node or edge namespace." else if(k=="mode" && name=="Code")"Source mode: concise omits equal defaults; complete emits every persistent field. Both reconstruct the native document." else if(k=="language")"Readable source language: r or python." else if(k=="path")if(name=="Export")"Local output path; PowerPoint also writes a .diagram.json source companion." else "Local output path." else if(k=="format")"Host format: json, html, pptx, python or r. SVG/PNG are browser operations. R PowerPoint requires optional zip." else if(grepl("Params$",k))"Named typed configuration constructor; supplied records replace that configuration." else if(k=="metadata")"Named list of supplied finite JSON metadata; use lists for arrays." else if(k=="cascade")"Explicitly remove dependent children and incident edges." else paste0("Typed ",gsub("_"," ",k)," value. See docs/API.md and schema.json for choices and bounds."),"}\n"),character(1)),collapse=""),"}\n\\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}\n")
 if(!length(entries))text <- sub(paste0(intToUtf8(92),"arguments{\n}"),"",text,fixed=TRUE)
 writeLines(text,file.path(args[[2]],"man",paste0(name,".Rd")),useBytes=TRUE)
}

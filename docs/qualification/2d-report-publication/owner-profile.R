library(DiagramEngine)
args <- commandArgs(TRUE)
parts <- list()
timer <- function(name,expr) {
 t <- as.numeric(Sys.time()); value <- force(expr)
 parts[[name]] <<- as.numeric(Sys.time())-t; value
}
read_asset <- function(name) {
 p <- timer(paste0(name,"_locate"),system.file("assets",name,package="DiagramEngine",mustWork=TRUE))
 v <- timer(paste0(name,"_read"),rawToChar(readBin(p,"raw",file.size(p))))
 Encoding(v) <- "UTF-8"
 v <- timer(paste0(name,"_normalize"),{
 if(startsWith(v,"\ufeff")) v <- sub("^\ufeff","",v,perl=TRUE)
 if(grepl("\r",v,fixed=TRUE,useBytes=TRUE)) v <- gsub("\r\n?","\n",v,perl=TRUE,useBytes=TRUE)
 sub("\n\\z","",v,perl=TRUE,useBytes=TRUE)
 })
 Encoding(v) <- "UTF-8";v
}
p <- timer("first_assets",AssetParts())
s <- read_asset("runtime.js")
s <- timer("script_escape",gsub("</script",paste0("<",intToUtf8(92),"/script"),s,fixed=TRUE,useBytes=TRUE))
s <- timer("style_escape",gsub("</style><script",paste0("<",intToUtf8(92),"/style><script"),s,fixed=TRUE,useBytes=TRUE))
css <- read_asset("style.css")
stopifnot(identical(charToRaw(s),charToRaw(p$script)),identical(charToRaw(css),charToRaw(p$style)))
d <- Open("dense.json")
times <- replicate(8L,{
 o <- timer("open",Open(d))
 b <- timer("json",DiagramEngine:::.de_json(o))
 x <- timer("render",Render(d,assets=FALSE,mode="reader"))
 unlist(parts[c("open","json","render")])
})
write.csv(as.data.frame(parts),paste0(args[1],"-stages.csv"),row.names=FALSE)
write.csv(t(times),paste0(args[1],"-renders.csv"),row.names=FALSE)

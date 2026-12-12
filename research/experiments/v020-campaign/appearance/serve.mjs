import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {dirname,extname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
const here=dirname(fileURLToPath(import.meta.url));
const names=["index.html","style.css","baseline.html","baseline.mjs","appearance.mjs","geometry.mjs","preview.mjs","held-frames.json"];
export async function serve({entry, snapshots, port=0}={}) {
  const entries=new Map(names.map(name=>[`/${name}`,resolve(here,name)]));
  if (entry) entries.set("/packed-entry.js",resolve(entry));
  if (snapshots) entries.set("/held-frames.json",resolve(snapshots));
  // Geometry imports the original, unmodified Sites v5 snapshot.
  entries.set("/creative-lab/dist/geometry.mjs",resolve(here,"../../creative-lab/dist/geometry.mjs"));
  const server=createServer(async(req,res)=>{
    const name=new URL(req.url,"http://localhost").pathname;
    const file=entries.get(name==="/" ? "/index.html":name);
    if(!file) {res.writeHead(404).end();return;}
    try {
      const bytes=await readFile(file);
      res.writeHead(200,{
        "Content-Type":{".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".json":"application/json"}[extname(file)],
        "Cache-Control":"no-store",
        "Content-Security-Policy":"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; style-src 'self'; style-src-attr 'none'; base-uri 'none'; frame-ancestors 'none'",
      }).end(bytes);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((yes,no)=>server.listen(port,"127.0.0.1",yes).on("error",no));
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>server.close()};
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const server=await serve({port:Number(process.env.PORT??4183)});
  console.log(server.url);
}

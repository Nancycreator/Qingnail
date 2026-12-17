// Bundle only this adapter for Pages. Never copy D1 state or the project root.
import {mkdirSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
const upstream=new URL(process.env.QING_WORKER_ORIGIN);
if(upstream.protocol!=="https:"||!upstream.hostname.endsWith(".workers.dev")||upstream.origin!==process.env.QING_WORKER_ORIGIN)throw Error("Expected an HTTPS Worker origin");
const dir=resolve(".sites-runtime/pages");
mkdirSync(dir,{recursive:true});
writeFileSync(dir+"/_worker.js",`
const upstream=${JSON.stringify(upstream.origin)};
export default {
  async fetch(request,env) {
    // A configured service binding preserves the public host and origin.
    if(env.SALON) return env.SALON.fetch(request);
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin && !["GET","HEAD"].includes(request.method))
      return new Response("Forbidden", { status: 403 });
    const target = new URL(upstream);
    target.pathname = url.pathname;
    target.search = url.search;
    const headers = new Headers(request.headers);
    headers.delete("Host");
    if(origin === url.origin) headers.set("Origin",upstream);
    return fetch(target, {method:request.method,headers,body:request.body,redirect:"manual"});
  }
};
`);
writeFileSync(dir+"/robots.txt","User-agent: *\\nDisallow: /\\n");
execFileSync("zip",["-q","../qing-pages.zip","_worker.js","robots.txt"],{cwd:dir});

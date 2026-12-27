// Compare all production outputs with an isolated export of the commit this
// branch left main at. Pass another commit as the first argument.
// No git worktree, checkout, branch, network access or writes to existing dist.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";

const git = (...args) => execFileSync("git",args,{encoding:"utf8"}).trim();
const sha = git("rev-parse","--verify","--end-of-options",
  (process.argv[2] ?? git("merge-base","origin/main","HEAD"))+"^{commit}");
const temp = mkdtempSync(join(tmpdir(),"windowverse-u31a-"));
const root = join(temp,"base");
const vite = resolve("node_modules/vite/bin/vite.js");
function build(cwd,dir) {
  execFileSync(process.execPath,[vite,"build","--outDir",dir,"--emptyOutDir"],{cwd,stdio:"inherit"});
  const files = {};
  function visit(prefix) {
    for (const f of readdirSync(join(dir,prefix),{withFileTypes:true})) {
      const path = prefix+f.name;
      if (f.isDirectory()) { visit(path+"/"); continue; }
      const data = readFileSync(join(dir,path));
      if (/\.(js|css|html)$/.test(path)) assert.doesNotMatch(data.toString(),/u31a-core|u31a-geometry|U30c-scroll|window\.u31a/);
      files[path] = {raw:data.length,gzip:gzipSync(data,{level:9}).length,
        sha256:createHash("sha256").update(data).digest("hex")};
    }
  }
  visit("");
  assert.ok(files["index.html"] && files["sw-build.js"]);
  return files;
}
try {
  mkdirSync(root);
  const archive=join(temp,"base.tar");
  execFileSync("git",["archive","--format=tar","--output="+archive,sha]);
  execFileSync("tar",["-xf",archive,"-C",root]);
  symlinkSync(resolve("node_modules"),join(root,"node_modules"),"junction");
  const base=build(root,join(temp,"before"));
  const candidate=build(process.cwd(),join(temp,"after"));
  mkdirSync("test-results/u31a",{recursive:true});
  writeFileSync("test-results/u31a/build.json",JSON.stringify({sha,base,candidate},null,2)+"\n");
  assert.deepEqual(candidate,base);
  console.log(Object.keys(base).length,"production files matched",sha.slice(0,7),"byte for byte");
} finally { rmSync(temp,{recursive:true,force:true}); }

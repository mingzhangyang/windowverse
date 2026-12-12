// Check repository-relative inline Markdown links and images without installing npm dependencies.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const files = execFileSync("git", ["ls-files", "-z", "*.md"], { encoding: "utf8" }).split("\0").filter(Boolean);
let checked = 0;
for (const file of files) {
  const markdown = readFileSync(file, "utf8").replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, "");
  for (const [, href] of markdown.matchAll(/\]\(([^\s)]+)\)/g)) {
    if (/^(?:[a-z][\w+.-]*:|\/|#)/i.test(href)) continue;
    const path = decodeURIComponent(href.split(/[?#]/, 1)[0]);
    checked++;
    if (!existsSync(resolve(dirname(file), path))) {
      console.error(`${file}: missing link target ${href}`);
      process.exitCode = 1;
    }
  }
}
console.log(`Checked ${checked} local paths in ${files.length} Markdown files.`);

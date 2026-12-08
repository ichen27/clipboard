// Fails when the app's folder is not something Slice OS would build, in Slice OS's own words.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ROOT, build, readAppFiles } from "./build.mjs";

const problems = [];
const files = await readAppFiles();
try {
  await build(files);
} catch (error) {
  problems.push(error.message);
}
const { id } = JSON.parse(await readFile(join(ROOT, "slice.json"), "utf8"));
if (!/^[a-z](?:[a-z0-9]|-(?!-)){1,30}[a-z0-9]$/.test(id ?? ""))
  problems.push("slice.json: id must be 3 to 32 lower-case letters, digits and single hyphens.");

if (problems.length > 0) {
  console.error(problems.map((problem) => "✖ " + problem).join("\n"));
  process.exit(1);
}
const bytes = files.reduce((sum, file) => sum + file.body.length, 0);
console.log(`✔ ${files.length} files, ${bytes} bytes: Slice OS builds the app.`);

// Writes dist/bundle.json: the app's source as Slice OS's slice_app_publish tool takes it. Slice
// OS builds the app from this, and reads its name, description and guide from app.json and
// guide.md among the files. See README.md, "Publishing".
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ROOT, build, readAppFiles, sent } from "./build.mjs";

const files = await readAppFiles();
try {
  await build(files);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const { id } = JSON.parse(await readFile(join(ROOT, "slice.json"), "utf8"));
await mkdir(join(ROOT, "dist"), { recursive: true });
await writeFile(join(ROOT, "dist", "bundle.json"), JSON.stringify({ files: sent(files) }));
console.log(`Wrote dist/bundle.json for "${id}" (${files.length} files).`);

// Reads the app's folder and builds it with Slice OS's own code (see slice-os.mjs): the same
// function that builds an app when it is published. The tests, the local preview, the check and
// the bundle sent to Slice OS all go through this file, so they agree on what the app is.
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { tsImport } from "tsx/esm/api";
import { ROOT, SLICE_OS, sliceOs } from "./slice-os.mjs";

export { ROOT };
export const APP_DIR = join(ROOT, "app");

const BINARY = ["png", "jpg", "jpeg", "gif", "webp", "ico", "woff2"];
const ending = (path) => /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase() ?? "";
/** Whether a file is sent to Slice OS as text. Pictures and fonts are sent as base64. */
export const isText = (path) => !BINARY.includes(ending(path));

/** Every file of the app, by its path inside app/, in a fixed order. */
export async function readAppFiles() {
  const files = [];
  async function walk(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name === ".DS_Store") continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else files.push({ path: relative(APP_DIR, path).split(sep).join("/"), body: await readFile(path) });
    }
  }
  await walk(APP_DIR);
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The app's files as Slice OS's slice_app_publish tool takes them. */
export const sent = (files) =>
  files.map((file) =>
    isText(file.path)
      ? { path: file.path, text: file.body.toString("utf8") }
      : { path: file.path, base64: file.body.toString("base64") },
  );

/** One of Slice OS's own source files. They are TypeScript, so they are read through tsx. */
const from = (path) => tsImport(join(SLICE_OS, "platform/src", path), import.meta.url);

let sliceCode;
/** Slice OS's build code, loaded once. */
function code() {
  sliceCode ??= (async () => {
    await sliceOs();
    const [{ buildApp }, { limits }, rules, door] = await Promise.all([
      from("app-shape/build.ts"),
      from("member-apps/publish.ts"),
      from("app-shape/rules.ts"),
      from("member-apps/front-door.ts"),
    ]);
    return { buildApp, limits, rules, policy: door.appPolicy() };
  })();
  return sliceCode;
}

const KIT_TYPES = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2" };

/**
 * The app as Slice OS would build it at publishing: the files people are served, the server
 * code as one module, and the names of the screens open to people outside Slice. Throws Slice
 * OS's own sentence when it would refuse the app.
 */
export async function build(files) {
  const { buildApp, limits, rules, policy } = await code();
  const app = buildApp(sent(files ?? (await readAppFiles())), { ...limits(false), server: true });
  return {
    name: app.name,
    description: app.description,
    files: app.built,
    server: app.server,
    screens: app.screens,
    openScreens: app.openScreens,
    /** Where the kit is answered at every app's address, and the browser rules on every answer. */
    kitAt: rules.KIT,
    policy,
  };
}

/** The kit's files as Slice OS serves them under `kitAt`: React, the kit, its look and its typeface. */
export async function kitFiles() {
  const { rules } = await code();
  const open = (name, folder) =>
    readFile(join(SLICE_OS, "platform/public", folder, name)).then((body) => ({
      path: name,
      type: KIT_TYPES[ending(name)],
      body,
    }));
  return Promise.all([
    ...rules.KIT_FILES.map((name) => open(name, "slice-kit/1")),
    ...rules.KIT_FONTS.map((name) => open(name, "fonts/dm-sans")),
  ]);
}

let doorCode;
/**
 * What Slice OS's door does to a request before an app's server code sees it, for the local
 * preview: the headers it sets for a member and for an outsider, which addresses are open, how
 * much an outsider may send, and the name of the semester it is now.
 */
export function door() {
  doorCode ??= (async () => {
    await sliceOs();
    const [{ setAsking, setOutside }, { OPEN_LIMITS, openKind }, { semesterOf }] = await Promise.all([
      from("member-apps/asking.ts"),
      from("member-apps/open.ts"),
      from("membership/semester.ts"),
    ]);
    return { setAsking, setOutside, openKind, openBodyBytes: OPEN_LIMITS.bodyBytes, semesterOf };
  })();
  return doorCode;
}

// A local stand-in for the app's address at Slice OS. It builds app/ with Slice OS's own build
// code, serves it under the browser rules Slice OS sets, runs app/server.ts on a local database,
// and plays Slice OS's door: who is signed in, what an outsider may reach, and the lookups a
// page can make. Everyone in it is made up.
//
// Usage: npm run dev [-- --port 4176] [--fresh] [--data .wrangler/preview]
//   /__as/<name>   be avery (runs the app), riley, sam, jordan, or nobody (not signed in)
//   /__busy/on     answer open addresses as Slice OS does when a page is over its limit; /__busy/off
import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, join } from "node:path";
import { parseArgs } from "node:util";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ROOT, build, door, kitFiles, readAppFiles } from "./build.mjs";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "4176" },
    // Start with an empty database.
    fresh: { type: "boolean", default: false },
    // Where the database is kept between runs.
    data: { type: "string", default: ".wrangler/preview" },
  },
});
const DATA = isAbsolute(values.data) ? values.data : join(ROOT, values.data);
const APP_ID = "clipboard";
const MEMBER_BODY_BYTES = 1024 * 1024;

/** Who can be signed in here. Avery runs the app; the others can only open it. */
const PEOPLE = {
  avery: { id: "member-avery", name: "Avery Alder", manager: true, position: "board", office: "President" },
  riley: { id: "member-riley", name: "Riley Reyes", manager: false, position: "pm", office: null },
  sam: { id: "member-sam", name: "Sam Okafor", manager: false, position: "consultant", office: null },
  // Jordan is one of the few members Slice OS shows nobody else: the organization is only them.
  jordan: { id: "member-jordan", name: "Jordan Kim", manager: false, position: "consultant", office: null, alone: true },
};
/** More of the firm, so there is someone to pick who never opens the app. */
const OTHERS = [
  { id: "member-priya", name: "Priya Nair", position: "council", office: "VP of Projects" },
  { id: "member-mateo", name: "Mateo Silva", position: "junior-pm", office: null },
];

const { setAsking, setOutside, openKind, openBodyBytes, semesterOf } = await door();
// Read before listening, so a missing checkout of Slice OS is said once, here.
const kit = new Map((await kitFiles()).map((file) => [file.path, file]));

if (values.fresh) await rm(DATA, { recursive: true, force: true });
const runtime = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    compatibilityDate: "2026-10-02",
    d1Databases: ["DB"],
    d1Persist: DATA,
  }),
);
const db = await runtime.getD1Database("DB");

let kept = { key: "" };
/** The app as it stands on disk, built again only when a file has changed, so an edit shows on reload. */
async function app() {
  const files = await readAppFiles();
  const hash = createHash("sha256");
  for (const file of files) hash.update(file.path).update("\0").update(file.body).update("\0");
  const key = hash.digest("hex");
  if (kept.key !== key) {
    const built = await build(files);
    const about = JSON.parse(files.find((file) => file.path === "app.json").body.toString("utf8"));
    const worker = built.server
      ? (await import(`data:text/javascript;base64,${Buffer.from(built.server).toString("base64")}`)).default
      : null;
    kept = { key, built, about, worker };
  }
  return kept;
}

function organization(member) {
  const semester = semesterOf(new Date());
  const everyone = member.alone ? [member] : [...Object.values(PEOPLE), ...OTHERS];
  const seen = (id) => everyone.some((one) => one.id === id);
  return {
    semester,
    positionNames: {
      board: "Executive Board",
      council: "Executive Council",
      pm: "Project Manager",
      "junior-pm": "Junior Project Manager",
      consultant: "Consultant",
    },
    roleNames: { pm: "Project manager", "junior-pm": "Junior project manager", consultant: "Consultant" },
    positions: everyone.map((one) => ({ memberId: one.id, name: one.name, semester, position: one.position, office: one.office })),
    projects: [
      {
        id: "project-harbor",
        client: "Harbor Street Bakery",
        semester,
        team: [
          { memberId: "member-riley", name: "Riley Reyes", role: "pm" },
          { memberId: "member-sam", name: "Sam Okafor", role: "consultant" },
          { memberId: "member-jordan", name: "Jordan Kim", role: "consultant" },
        ].filter((one) => seen(one.memberId)),
      },
    ],
  };
}

let busy = false;

/** The request's body, or null when it is more than `most` bytes. */
async function bodyOf(request, most) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > most) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host ?? `127.0.0.1:${values.port}`}`);
  const path = url.pathname;
  const reading = request.method === "GET" || request.method === "HEAD";
  let policy = "default-src 'none'";
  const send = (status, type, body, more = {}) => {
    response.writeHead(status, {
      ...(type ? { "Content-Type": type } : {}),
      "Content-Security-Policy": policy,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...more,
    });
    response.end(request.method === "HEAD" ? undefined : body);
  };
  const text = (status, body, more) => send(status, "text/plain; charset=utf-8", body, more);
  const json = (status, body, more) => send(status, "application/json; charset=utf-8", JSON.stringify(body), more);
  // A switch a person flips in the address bar goes back to the app; a test is told it worked.
  const flipped = (more = {}) =>
    (request.headers.accept ?? "").includes("text/html") ? send(302, null, "", { Location: "/", ...more }) : send(204, null, "", more);

  try {
    const { built, about, worker } = await app();
    policy = built.policy;
    const cookie = /(?:^|;\s*)as=([a-z]+)/.exec(request.headers.cookie ?? "")?.[1] ?? "avery";
    const member = Object.hasOwn(PEOPLE, cookie) ? PEOPLE[cookie] : null;
    const file = (name) => built.files.find((item) => item.path === name);
    const serve = (item, more) => send(200, item.type, Buffer.from(item.body), more);
    /** Passes the request to the app's server code with the headers Slice OS would set. */
    const ask = async (headers, most, more = {}) => {
      if (!worker) return json(404, { error: "This app has no server code." }, more);
      const body = reading ? undefined : await bodyOf(request, most);
      if (body === null) return json(413, { error: "That is too much to send in one request." }, more);
      let answered;
      try {
        answered = await worker.fetch(new Request(url, { method: request.method, headers, body }), { DB: db });
      } catch (error) {
        console.error(`${request.method} ${path} failed in app/server.ts:`, error);
        return json(502, { error: "This app's server code failed." }, more);
      }
      return send(answered.status, answered.headers.get("Content-Type"), Buffer.from(await answered.arrayBuffer()), more);
    };

    // ---- The preview's own switches ----
    if (path.startsWith("/__as/")) {
      const name = path.slice("/__as/".length);
      if (name !== "nobody" && !Object.hasOwn(PEOPLE, name)) return text(404, `Nobody here is called ${name}. Try: ${Object.keys(PEOPLE).join(", ")}, nobody.`);
      return flipped({ "Set-Cookie": `as=${name}; Path=/; SameSite=Lax; HttpOnly` });
    }
    if (path === "/__busy/on" || path === "/__busy/off") {
      busy = path.endsWith("/on");
      return flipped();
    }

    // ---- What Slice OS answers for everyone: the kit, and whatever the app has opened ----
    if (path.startsWith(`${built.kitAt}/`)) {
      const item = kit.get(path.slice(built.kitAt.length + 1));
      return item ? serve(item) : text(404, "Not found");
    }
    const unlisted = { "X-Robots-Tag": "noindex, nofollow" };
    const open = built.openScreens.length > 0 ? openKind(path) : null;
    if (open === "api") {
      const change = !reading;
      if (busy)
        return json(429, { error: change ? "This page is taking too many answers just now. Try again in a minute." : "This page is busy. Try again in a minute." }, unlisted);
      return await ask(setOutside(new Headers(request.headers)), openBodyBytes, unlisted);
    }
    if (open === "page") {
      if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
      const name = /^\/open\/([^/]+)\/?$/.exec(path)?.[1];
      const item = file(path === "/open" || path === "/open/" ? "open/index.html" : path.slice(1)) ?? (name && built.openScreens.includes(name) ? file("open/index.html") : null);
      return item ? serve(item, unlisted) : text(404, "Not found", unlisted);
    }

    // ---- Everything else is for a member. Slice OS would send anyone else to sign in. ----
    if (!member) return text(401, "This address is for members of Slice. In the preview, open /__as/avery to be one.");
    if (path === "/__slice/me")
      return json(200, { id: member.id, name: member.name, manager: member.manager, preview: false, app: { id: APP_ID, name: built.name }, slice: "https://sliceos.app", powers: [] });
    if (path === "/__slice/organization") return json(200, organization(member));
    if (path.startsWith("/__slice/people/")) {
      const one = [...Object.values(PEOPLE), ...OTHERS].find((person) => person.id === path.slice("/__slice/people/".length));
      return one ? json(200, { id: one.id, name: one.name, role: one.office ?? "", picture: null, details: null }) : json(404, { error: "This profile is not available." });
    }
    // Slice OS counts time in apps with these two; here they do nothing.
    if (path === "/__slice/seen") return send(204, null, "");
    if (path === "/__slice/seen.js") return send(200, "text/javascript; charset=utf-8", "");
    if (path === "/__slice/count") {
      const screen = url.searchParams.get("screen");
      const event = url.searchParams.get("event");
      const counted = (screen !== null && built.screens.includes(screen)) || (event !== null && (about.events ?? []).some((item) => item.name === event));
      if (counted) return send(204, null, "");
      // Slice OS's own refusal, so a mistyped name is found here and not after publishing.
      return json(400, { error: event !== null ? `This app counts nothing named "${event.slice(0, 40)}". List it in app.json under "events", as { "name", "label" }.` : "Say which screen was shown, or what happened." });
    }
    if (path.startsWith("/__slice/")) return text(404, "Not found");
    if (path === "/api" || path.startsWith("/api/"))
      return await ask(setAsking(new Headers(request.headers), APP_ID, member, member.manager, []), MEMBER_BODY_BYTES);

    if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
    // A screen has its own address: "/edit" is the page, with the screen from screens/edit.tsx on it.
    const name = path.replace(/^\/|\/$/g, "");
    const item = file(path === "/" ? "index.html" : path.slice(1)) ?? (built.screens.includes(name) ? file("index.html") : null);
    return item ? serve(item) : text(404, "Not found");
  } catch (error) {
    // What Slice OS would refuse at publishing, shown where the app would be.
    text(500, `The app does not build:\n\n${error?.message ?? error}\n`);
  }
});

// Built once before listening, so an app that does not build says so in the terminal too.
await app().catch((error) => console.error(`The app does not build:\n\n${error.message}\n`));
server.listen(Number(values.port), "127.0.0.1", () => {
  console.log(`Clipboard is at http://127.0.0.1:${values.port}/ as Avery Alder, who is made up and runs the app.`);
  console.log(`Be someone else at /__as/riley, /__as/sam, /__as/jordan or /__as/nobody. Answers are kept in ${values.data}.`);
});

for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    server.close();
    await runtime.dispose().catch(() => {});
    process.exit(0);
  });

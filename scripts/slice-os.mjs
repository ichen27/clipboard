// Fetches Slice OS's own code, at one pinned commit, into .slice-os/. The app is built, checked
// and previewed with it, so this repository carries no copy of Slice OS's rules that could fall
// behind. Slice OS's check at publishing is still the one that counts.
//
//   npm run slice-os
//
// It reads the public repository and needs no sign-in. It does nothing when the pinned commit
// is already there. To move to a newer Slice OS, change COMMIT and run the checks.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const SLICE_OS = join(ROOT, ".slice-os");
const SOURCE = "https://github.com/sliceconsultingsu/slice-launcher.git";
/** Includes screens for people outside Slice in the app format (slice-launcher pull request 186). */
export const COMMIT = "1dce29b48201fa6428b71a91824623a7046e6d3f";
/** What is needed of it: the code that builds an app, and the kit's files as they are served. */
const PARTS = ["platform/src", "platform/public/slice-kit", "platform/public/fonts"];

const git = (args, cwd) =>
  execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();

function at() {
  try {
    return git(["rev-parse", "HEAD"], SLICE_OS);
  } catch {
    return null;
  }
}

export async function sliceOs() {
  if (existsSync(join(SLICE_OS, ".git")) && at() === COMMIT) return SLICE_OS;
  await rm(SLICE_OS, { recursive: true, force: true });
  git(["clone", "--quiet", "--filter=blob:none", "--no-checkout", SOURCE, SLICE_OS], ROOT);
  git(["sparse-checkout", "set", ...PARTS], SLICE_OS);
  git(["-c", "advice.detachedHead=false", "checkout", "--quiet", COMMIT], SLICE_OS);
  return SLICE_OS;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await sliceOs();
  console.log(`Slice OS's code is in .slice-os/ at ${COMMIT.slice(0, 7)}.`);
}

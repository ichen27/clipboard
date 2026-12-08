# Clipboard

Make a form, share it by a link or a QR code, read the answers and save them as a CSV file. Clipboard is a member app for [Slice OS](https://sliceos.app), the app launcher of Slice Consulting.

## Status

**Being built. It is not published and cannot be used yet.** This repository holds the design, the plan, and the test harness the rest is built on. The README is rewritten as the app takes shape.

- [The design](docs/superpowers/specs/2026-12-07-clipboard-design.md): what Clipboard does, who can do what, and its limits.
- [The plan](docs/superpowers/plans/2026-12-07-clipboard.md): the order it is built in.

## Run the checks

You need [Node.js](https://nodejs.org) 22 or newer, git, and a network connection the first time, when Slice OS's own code is fetched from its public repository.

```sh
git clone https://github.com/ichen27/clipboard.git
cd clipboard
bash ci/run.sh
```

That installs the tools, fetches Slice OS's build code at a pinned commit into `.slice-os/`, runs the tests, and builds the app the way Slice OS does when an app is published.

## Contributing and reporting problems

Open an issue at <https://github.com/ichen27/clipboard/issues> with what you did, what you expected and what happened. For a change, open a pull request from a branch; the `test` check has to pass. [AGENTS.md](AGENTS.md) has the rules the code keeps to.

## License

[MIT](LICENSE). Notices for what Clipboard uses from others are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

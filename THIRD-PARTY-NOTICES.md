# Third-party notices

Clipboard's own code is under the MIT license in [LICENSE](LICENSE).

## QR Code generator library, by Project Nayuki

`app/parts/qrcodegen.js` is Project Nayuki's QR Code generator library, which turns a form's address into the grid of dark and light squares. It is part of the published app.

- Source: <https://github.com/nayuki/QR-Code-generator>, file `typescript-javascript/qrcodegen.ts`, at commit `9a217d443937f60cc56c1458c39a211d7f2d3af5`
- Home page: <https://www.nayuki.io/page/qr-code-generator-library>
- License: MIT. The copyright and permission notice is kept at the top of the file, as the license requires.

How the file was made, so it can be made again or updated:

```sh
curl -sSLO https://raw.githubusercontent.com/nayuki/QR-Code-generator/9a217d443937f60cc56c1458c39a211d7f2d3af5/typescript-javascript/qrcodegen.ts
npx -p typescript@5.9.3 tsc --target ES2020 --module none --newLine lf qrcodegen.ts
```

Three changes were then made to the JavaScript the compiler wrote, and no others: a note saying where the file came from; the `"use strict";` line left out, because a module is always strict; and a last line, `export { qrcodegen };`, so the app's own code can import the library. The file was first made this way for the Slice QR Code Generator app, which its note names, and is copied here unchanged. Slice OS lets an app import only its own files, which is why the library is copied in and not installed.

## Slice OS's build code and kit

The checks, the tests and the local preview fetch Slice OS's own code from its public repository, [sliceconsultingsu/slice-launcher](https://github.com/sliceconsultingsu/slice-launcher), at the commit named in `scripts/slice-os.mjs`, into `.slice-os/`. That folder is not part of this repository and is not redistributed here. Slice OS is under the MIT license, copyright Slice Consulting.

## Development tools

The tools in `package.json` (among them `jsqr`, which the tests use to read a QR code back) are installed from npm for development only and are not part of the app that is published. Each carries its own license in `node_modules/`.

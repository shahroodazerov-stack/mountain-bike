# mountain-bike

Downhill mountain bike game in the browser: three.js on a custom C++ physics and terrain core compiled to WebAssembly.

```sh
npm i && npm run dev      # play
node engine/test.mjs      # engine self-check
sh engine/build.sh        # rebuild WASM (needs LLVM clang + wasm-ld, only if engine.cpp changed)
```

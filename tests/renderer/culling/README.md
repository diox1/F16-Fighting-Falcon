# Forest culling benchmark

Use Node.js 22 or newer and Rust 1.85 or newer with the `wasm32-unknown-unknown` target. If you use rustup and the target is missing, run `rustup target add wasm32-unknown-unknown`. No npm or Cargo packages are required.

From the project root, generate the two ignored files and run the benchmark.

```sh
cd tests/renderer/culling
node capture.mjs
rustc --edition 2024 --target wasm32-unknown-unknown --crate-type cdylib \
  -C opt-level=3 -C panic=abort -C lto=fat -C target-feature=+simd128 \
  -C strip=symbols cull.rs -o cull.wasm
node run.mjs
```

On Node 22.0–22.6, use `node --experimental-default-type=module capture.mjs` for the game's ES modules. Regenerate `traces.bin` after changes to the scenery or forest culling and rebuild `cull.wasm` after changes to `cull.rs`.

For browser results, run `python3 ../serve.py` from this directory and open [Forest culling](http://127.0.0.1:8442/tests/renderer/culling/index.html). The page runs automatically and stores the results in `window.result`.

Each run checks the ordered visible indices against Three.js for 180 recorded frames. Results report median microseconds per frame and quartiles for 12 batches. Resident Wasm reads preloaded data. Copy-in Wasm also copies packed inputs every frame. The test excludes scene generation, object packing, GPU uploads and rendering.

## Blood variant

Use [Blood 0.0.23](https://github.com/anomalyco/blood/releases/tag/v0.0.23) with a WebAssembly-capable Clang and `wasm-ld`. The [upstream Wasm test](https://github.com/anomalyco/blood/blob/dev/bench/wasm/README.md) specifies Clang 23. Set `BLOOD_CC` and `BLOOD_WASM_LD` to select those executables if needed. From `tests/renderer/culling` with the same `traces.bin` as above, build and verify without timing.

```sh
cd blood
blood check
blood build forest.cull --emit cdylib --target wasm32-unknown-unknown \
  --release --opt 3 -o ../cull-blood.wasm
cd ..
node run.mjs --blood --verify-only
```

Open the [Blood browser run](http://127.0.0.1:8442/tests/renderer/culling/index.html?blood) on the same server. Omitting `?blood` selects Rust. Both use the same typed-array JavaScript baseline and the same test order. Blood receives three checked slices as six address and length arguments. Rust takes four arguments and relies on caller-provided buffer bounds. Compiler, ABI and bounds-checking costs are part of each result.

The benchmark used the official Blood 0.0.23 archive verified against its GitHub release SHA-256 digest. The compiler produced bitcode without a WebAssembly data layout. Before linking with `wasm-ld`, a temporary step supplied LLVM’s canonical wasm32 layout only for modules targeting wasm32 that lacked a layout. The module has no host imports. A standard build with Clang 23 may produce different timings.

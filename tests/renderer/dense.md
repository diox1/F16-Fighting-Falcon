# Dense geometry benchmark

Run `python3 tests/renderer/serve.py` from the project root and open [dense.html](http://127.0.0.1:8442/tests/renderer/dense.html). The page runs automatically and sets `window.result` on completion. Check that `errors` is empty and all six rows are present. Use `?wall` to disable GPU queries or `?quick` for a shorter check.

## Workload

Each density takes the first 32,768, 131,072 or 524,288 objects from one seeded valley. Both paths use F-16 Fighting Falcon’s indexed river talus mesh from `forest.js` (21 vertices, 33 triangles), simple vertex colors, one instanced draw, a 1280 × 720 RGBA8 target and a depth test. Both apply the same six integer plane tests to each bounding sphere.

- WebGL2 tests candidates in JavaScript and uploads the accepted 16-byte records every frame.
- WebGPU keeps candidates resident. Each 128-thread group reserves space for its survivors with one global atomic addition. The resulting count and instance stream feed `drawIndexedIndirect` without CPU readback.

## Measurements

Run 12 warmup pairs and 64 measured pairs on a fixed camera path. Alternate API order and wait for each pass to finish. Report nearest-rank p50 and p95 in milliseconds.

| Column | Scope |
| --- | --- |
| CPU | Time through submission, including JS culling, uploads and command encoding where applicable. Zero can reflect clock resolution. |
| GPU | WebGL2 clear and draw, or WebGPU compute start through draw completion. The GL upload and WebGPU count reset precede the respective timers. GPU n counts valid samples. |
| Wall | Start through completion, using a one-pixel GL read or WebGPU queue completion. Includes synchronization overhead. |
| Visible | Median number of accepted instances over the camera path. |
| Cover | Percentage of pixels drawn in the final frame. |
| Mask and MAE | Worst coverage disagreement and mean absolute RGB error in byte values against the first path. |

After timing, replay the first, middle and last poses. Require exact visible record membership, allowing different draw order. Fail if masks differ by more than 0.25% of pixels or RGB error exceeds 0.8 on a 0–255 scale.

This measures per-object culling and rendering under heavy load. F-16 Fighting Falcon normally culls forest tiles and reuses unchanged batches. The benchmark excludes terrain, materials, weather, presentation and frame overlap, so the timings cannot predict full-game FPS.

# Third-party notices

The components below retain their own licenses. Keep the linked license files with copies of the corresponding assets, including when distributing the game from `dist/` alone.

## Renderer

The two browser modules match the published [Three.js r180 release](https://github.com/mrdoob/three.js/tree/r180). The game ships `three.module.min.js` as `dist/three.module.js` and `three.core.min.js` as `dist/three.core.min.js`. Copyright © 2010–2025 three.js authors. [MIT license](dist/three-LICENSE.txt).

- The core module includes [Mapbox Earcut 3.0.1](https://github.com/mrdoob/three.js/blob/r180/src/extras/lib/earcut.js) for polygon triangulation. Copyright © 2024 Mapbox. [ISC license](dist/earcut-LICENSE.txt).
- The [Three.js tone-mapping shader](https://github.com/mrdoob/three.js/blob/r180/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js) adapts the ACES fit from [ltc_code](https://github.com/selfshadow/ltc_code/blob/master/webgl/shaders/ltc/ltc_blit.fs). See Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt, [*Real-Time Polygonal-Light Shading with Linearly Transformed Cosines*](https://eheitzresearch.wordpress.com/415-2/), ACM Transactions on Graphics 35(4), 2016. [Copyright and redistribution terms](dist/ltc-LICENSE.txt).
- The same shader credits [Filament](https://github.com/google/filament/pull/7236) as the basis for its GLSL adaptation of AgX. The upstream [tone mapper](https://github.com/google/filament/blob/main/filament/src/ToneMapper.cpp) is copyright © 2021 The Android Open Source Project. [Apache License 2.0](dist/filament-LICENSE.txt).

## Web fonts

The Latin WOFF2 files in `dist/fonts/` use the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). Each family’s file includes its copyright notice and full terms.

| Family | Bundled weights | License and attribution |
| --- | --- | --- |
| [Barlow](https://github.com/google/fonts/tree/main/ofl/barlow) | 400, 500, 600, 700 | [Barlow Project Authors](dist/fonts/barlow-LICENSE.txt) |
| [Barlow Condensed](https://github.com/google/fonts/tree/main/ofl/barlowcondensed) | 500, 600, 700, 800 | [Barlow Project Authors](dist/fonts/barlow-condensed-LICENSE.txt) |
| [Chakra Petch](https://github.com/google/fonts/tree/main/ofl/chakrapetch) | 700 italic | [Chakra Petch Project Authors](dist/fonts/chakra-petch-LICENSE.txt) |
| [IBM Plex Mono](https://github.com/google/fonts/tree/main/ofl/ibmplexmono) | 400, 500 | [IBM Corp., reserved font name “Plex”](dist/fonts/ibm-plex-mono-LICENSE.txt) |
| [Rajdhani](https://github.com/google/fonts/tree/main/ofl/rajdhani) | 700 | [Indian Type Foundry](dist/fonts/rajdhani-LICENSE.txt) |

## Project assets and external resources

This edition is built on [F-16 Fighting Falcon](https://github.com/sumohax0r/F16-Fighting-Falcon), copyright (c) 2026 sumohax0r, [MIT license](LICENSE). [Artwork notes](ARTWORK.md) document the rock texture, the sky studies and the rendered menu images. The [terrain generator](tools/fjord.cpp) produces the map and canyon path procedurally. The original music and sound recordings are not included.

Server operators supply any [GeoIP country databases](server/regions.md) separately. The optional [PlayCanvas benchmark](tests/renderer/README.md) requires a separate engine install.

import {art} from './edition.js';

export const source='https://github.com/sumohax0r/F16-Fighting-Falcon';
export const creditLine='Built on F-16 Fighting Falcon by sumohax0r, MIT';
const mit=`MIT License

Copyright (c) 2026 sumohax0r

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const parts=[
  ['Three.js r180','© 2010–2025 three.js authors, MIT','three-LICENSE.txt'],
  ['Earcut 3.0.1','© 2024 Mapbox, ISC','earcut-LICENSE.txt'],
  ['ACES fit from ltc_code','Heitz, Dupuy, Hill and Neubelt','ltc-LICENSE.txt'],
  ['AgX tone mapping from Filament','© 2021 The Android Open Source Project, Apache 2.0','filament-LICENSE.txt'],
  ['Barlow','The Barlow Project Authors, OFL 1.1','fonts/barlow-LICENSE.txt'],
  ['Barlow Condensed','The Barlow Project Authors, OFL 1.1','fonts/barlow-condensed-LICENSE.txt'],
  ['Chakra Petch','The Chakra Petch Project Authors, OFL 1.1','fonts/chakra-petch-LICENSE.txt'],
  ['IBM Plex Mono','IBM Corp., OFL 1.1','fonts/ibm-plex-mono-LICENSE.txt'],
  ['Rajdhani','Indian Type Foundry, OFL 1.1','fonts/rajdhani-LICENSE.txt']
];
export function creditsHTML(){
  const link=(href,text)=>'<a href="'+href+'" target="_blank" rel="noopener noreferrer">'+text+'</a>';
  return '<div class="credits"><p><strong>'+link(source,creditLine)+'</strong></p>'+
    '<p>The flight model, the fjords, the missions and nearly all of the code are their work. The name, the paint and the logo are ours. This game is not connected to the aircraft’s maker or to any air force.</p>'+
    '<pre>'+mit+'</pre><h3>Also inside</h3><ul>'+
    parts.map(([name,by,file])=>'<li>'+name+' · '+by+' · '+link(art(file),'licence')+'</li>').join('')+'</ul></div>';
}

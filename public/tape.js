const around=(n,fn)=>Array.from({length:n},(_,k)=>fn(k)).join('')
const wheel=(x)=>`<g transform="translate(${x} 144)">
 <circle r="31.4" fill="#11100f" stroke="#614f40" stroke-width="1"/>
 <circle r="28" fill="url(#hub)" stroke="#070707" stroke-width="2.5"/>
 <g class="spin">
 ${around(12,k=>`<path transform="rotate(${30*k})" d="M-2 -26 L-1 -20 H1 L2 -26" fill="#8f806e"/>`)}
 <circle r="18.5" fill="#211f1c" stroke="#9f9582" stroke-width="1.5"/>
 ${around(6,k=>`<rect transform="rotate(${60*k})" x="-3.5" width="7" y="-20" height="8.5" fill="#efe4cb" rx=".9"/>`)}
 </g>
</g>`
const screw=(x,y,a)=>`<g transform="translate(${x} ${y})"><circle r="8.3" cy=".9" fill="#ff9460"/><circle r="8" fill="#92280e"/><circle cy="-.1" r="6" stroke="#301d11" fill="url(#metal)"/><path d="M-4 0h8 M0 -4v8" stroke="#34291e" stroke-width="2.5" transform="rotate(${a})"/></g>`
const grad=(id,...colors)=>`<linearGradient id="${id}" x1="0" y1="0" x2="0.1" y2="1">${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
document.querySelector('#cassette').innerHTML=`<svg viewBox="0 0 520 328" xmlns="http://www.w3.org/2000/svg">
<defs>
 ${grad('case','#ff7a42','#ff5424','#fc481d','#f44419','#ea3711')}
 ${grad('edge','#ffbd75','#eb4912','#d3320b','#a01e08')}
 ${grad('face','#fff4d9','#ffefcd','#f8e7c3')}
 ${grad('hub','#fffff4','#f4e6c9','#d8c9ac')}
 ${grad('glass','#181816','#35332e','#292722','#131311')}
 ${grad('metal','#443e38','#f2e1c1','#a79b8a','#8e7d6b')}
 ${grad('lip','#fa5c2b','#f5491a','#dc2c09')}
 <pattern id="grip" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h4" stroke="#992708" opacity=".55" stroke-width="1.6"/><path d="M0 3h4" stroke="#ff8759" opacity=".63"/></pattern>
 <clipPath id="sticker"><rect x="34" y="27" width="452" height="205" rx="16"/></clipPath>
 <clipPath id="slot"><rect x="213" y="123.5" width="94" height="41" rx="5"/></clipPath>
</defs>
<rect x="2" y="7" width="516" height="319" rx="21" fill="#86230e"/>
<rect x="1" y="2" width="518" height="321" rx="20" fill="url(#edge)" stroke="#b92d0b" stroke-width="1.6"/>
<rect x="4" y="4" width="512" height="314" rx="17" fill="url(#case)" stroke="#f84512" stroke-width="1.4"/>
<rect x="7" y="7" width="506" height="308" rx="15" stroke="#ffe2ad" opacity=".34" fill="none"/>
<path fill="url(#grip)" d="M10 38H23V276H10zM497 38H510V276H497zM30 252h55v45H30zM435 252h55v45h-55z"/>
<rect x="29" y="21" width="462" height="217" rx="20" stroke="#ff8858" stroke-width="2" fill="#e63c13"/>
<rect x="30" y="21" width="460" height="215" rx="20" fill="#aa320d" opacity=".6"/>
<g clip-path="url(#sticker)">
<rect x="34" y="27" width="452" height="205" fill="url(#face)"/>
<path stroke="#a9997b" stroke-width="1" d="M102 87h365M102 62h365" opacity=".65"/>
<rect x="50" y="43" width="39" height="39" rx="5" fill="#262421"/>
<text x="69.5" y="72" font-family="Body" fill="#fff4d9" font-weight="700" font-size="27" text-anchor="middle" id="side">A</text>
<g transform="rotate(-3 189 69)">
<text x="113" y="77" font-family="Pen" font-size="48" fill="#202023" id="from">From Aai</text>
<path id="doodle" d="M296 81 C285 69 268 55 277 50 C283 46 290 54 293 62 C297 51 307 42 311 49 C316 56 300 69 296 81 L293 77" fill="none" stroke="#e63619" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
</g>
<text x="463" y="79" text-anchor="end" font-size="15" font-family="Mono" fill="#382f24" id="stamp">8:42 AM</text>
<path d="M32 101h456v19H32z" fill="#ffb125"/><path d="M32 120h456v20H32z" fill="#ff771b"/><path d="M32 140h456v21H32z" fill="#f74017"/><path d="M32 161h456v24H32z" fill="#232220"/>
<rect x="113" y="96" width="294" height="95" rx="47.5" fill="#fff0d2"/>
<rect x="118" y="101" width="284" height="86" rx="43" fill="#161615"/>
<rect x="121" y="104" width="278" height="80" rx="40" fill="url(#glass)" stroke="#484540" stroke-width="1"/>
<rect x="210" y="120.5" width="100" height="47" rx="7" stroke="#4b4a45" stroke-width="1.3" fill="#0f0e0d"/>
<g clip-path="url(#slot)">
 <rect x="213" y="123.5" width="94" height="41" fill="#c7b79d"/>
 <circle cx="157" cy="144" r="90" stroke="#211f1c" stroke-width="4" fill="#38302a"/>
 <circle cx="363" cy="144" r="70" stroke="#211f1c" stroke-width="4" fill="#38302a"/>
 <path d="M250 165l15 -42h7l-15 42m5 0l15 -42h17l-15 42" fill="#fff" opacity=".18"/>
</g>
${around(17,i=>`<path d="M${218+5.25*i} 170v${i%4?3:6}" stroke-width="1.25" stroke="#c3b7a6"/>`)}
${wheel(162)}${wheel(358)}
<g fill="#252321" font-family="Mono" font-size="13.5" letter-spacing=".8">
<text x="51" y="215">TYPE I</text><text x="261" y="215" text-anchor="middle" id="tapeDate">TODAY</text>
<text x="467" y="216" text-anchor="end" font-family="Body" font-size="20" font-weight="700" letter-spacing="-.7">C60</text>
</g>
<path stroke="#312e27" stroke-width="1.4" d="M112 210h92m112 0h92"/>
</g>
<rect x="34" y="27" width="452" height="205" rx="16" fill="none" stroke="#642004" stroke-opacity=".32" stroke-width="1.5"/>
<path d="M87 321l17-63q2-9 11-9h290q9 0 11 9l17 63" fill="url(#lip)" stroke="#aa280b" stroke-width="2"/>
<path d="M90 318l17-60q1-6 9-6h288q8 0 9 6l17 60" fill="none" stroke="#ff9969" stroke-width="2"/>
<path d="M94 317h332" stroke="#a52406" stroke-width="2"/>
${[133,193,327,387].map((x,i)=>`<g transform="translate(${x} ${i==0||i==3?295:284})"><circle r="11" cy="1.5" fill="#ff9862"/><circle r="10.5" fill="#9f2507"/><circle r="8" cy="1" fill="#221c19" stroke="#641d0b" stroke-width="1"/></g>`).join('')}
${screw(18,19,20)}${screw(502,19,66)}${screw(18,303,45)}${screw(502,303,15)}${screw(260,265,17)}
</svg>`

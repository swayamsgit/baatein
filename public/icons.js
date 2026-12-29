const $=id=>document.getElementById(id)
const shapes={
 listen:'<path d="M3 16v-4a9 9 0 0118 0v4"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>',
 doc:'<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h4M9.5 12h5M9.5 15.5h5"/>',
 tape:'<rect x="1.5" y="4.5" width="21" height="15" rx="2.5"/><circle cx="8" cy="11" r="2.25"/><circle cx="16" cy="11" r="2.25"/><path d="M6 19l1.5-3h9l1.5 3"/>',
 heart:'<path d="M12 21S2 15 2 8.6C2 3.3 8.5 1 12 6.4 15.5 1 22 3.3 22 8.6 22 15 12 21 12 21Z"/>',
 settings:'<circle cx="12" cy="12" r="3.6"/><path d="M10 2h4l.7 2.4 2 .9 2.3-1.1 2.3 3.6-1.8 2v4.4l1.8 2-2.3 3.6-2.3-1.1-2 .9L14 22h-4l-.7-2.4-2-.9L5 19.8l-2.3-3.6 1.8-2V9.8l-1.8-2L5 4.2l2.3 1.1 2-.9Z"/>',
 wave:'<path stroke-width="2.6" d="M2 10v4m5-8v12m5-15v18m5-14v10m5-7v4"/>',
 play:'<path fill="currentColor" stroke="none" d="M5.8 4.5q0-3.4 3-1.7l12 7.4q2.9 1.8 0 3.6l-12 7.4q-3 1.7-3-1.7Z"/>',
 pause:'<path stroke-width="5" d="M7.5 5v14m9 0V5"/>',
 next:'<path fill="currentColor" d="M5 5.5q0-1.5 1.6-.6l9.1 6.2q1.4.9 0 1.8L6.6 19q-1.6.9-1.6-.6Z"/><path stroke-width="3" d="M19 5v14"/>',
 transcript:'<rect x="2" y="3" width="20" height="18" rx="4"/><path d="M6.5 8h11m-11 4h11m-11 4H13"/>',
 mic:'<rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 10.5v1a7 7 0 0014 0v-1M12 19v3"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>'
}
shapes.prev='<g transform="translate(24 0) scale(-1 1)">'+shapes.next+'</g>'
function icon(k){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+shapes[k]+'</svg>'}
Object.assign(shapes,{
 reset:'<path d="M3 5v6h6m-6 0a9 9 0 1 1 2 7"/>',
 radio:'<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15m15-15a10.6 10.6 0 0 1 0 15"/>',
 translate:'<path d="M2 5h12M8 2v3m3 0C10 10 7 14 2 16M5 9c1 2.8 3 5 6 6m1 6 5-12 5 12m-8-4h6"/>',
 down:'<path d="m6 9 6 6 6-6"/>',
 keys:'<rect x="1" y="5" width="22" height="15" rx="3"/><path d="M5 9h.2M9.4 9h.2m4.7 0h.2m4.3 0h.2M5 12.5h.2m4.2 0h.2m4.7 0h.2m4.3 0h.2M8 16h8"/>',
 setup:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/>',
 check:'<path d="m4 12 5 5L20 6"/>',
 pen:'<path d="m14 5 5 5M4 15l-1 6 6-1L21 8q2-2-5-5Z"/>'
})
const ico=k=>'<i>'+icon(k)+'</i>'

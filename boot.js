// theme, accent and rail state from the local cache before the first paint so nothing flickers (no inline script: CSP)
document.documentElement.classList.add("noanim");  // app.js turns motion on after loading (if wanted)
// the accent and black or white for the text on it, whichever has more contrast (WCAG: at least 4.5:1); without an accent the theme decides
function setAccent(a) {
  const st = document.documentElement.style;
  if (!a) { st.removeProperty("--accent"); st.removeProperty("--on-accent"); return; }
  const [r, g, b] = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  st.setProperty("--accent", a); st.setProperty("--on-accent", .2126 * r + .7152 * g + .0722 * b > .179 ? "#000" : "#fff");
}
try{const t=localStorage.getItem("rv-theme");if(t&&t!=="system")document.documentElement.dataset.theme=t;const a=localStorage.getItem("rv-accent");setAccent(a);const f=JSON.parse(localStorage.getItem("rv-fonts")||"{}");for(const k in f)if(f[k])document.documentElement.style.setProperty(k,`"${f[k]}", ${k==="--mono"?"ui-monospace,monospace":"system-ui,sans-serif"}`);for(const c of ["adv","vim"])if(localStorage.getItem("rv-"+c)==="1")document.documentElement.classList.add(c);if(localStorage.getItem("rv-rail")==="1")document.documentElement.classList.add("rail-open")}catch{}

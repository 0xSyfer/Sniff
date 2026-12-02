/* Sniff — styles: the score badge on avatars and the report card (both in shadow roots). */
(function (root) {
  root.SNIFF_BADGE_CSS = `
:host{all:initial}
.b{--s:22px;width:var(--s);height:var(--s);border-radius:50%;display:grid;place-items:center;background:var(--c,#7C5CFF);color:#fff;
font:800 calc(var(--s) * .46)/1 -apple-system,BlinkMacSystemFont,"SF Pro Text","Inter",system-ui,sans-serif;letter-spacing:-.3px;
box-shadow:0 0 0 2px var(--ring,#fff),0 2px 6px rgba(0,0,0,.25);cursor:pointer;transition:transform .15s;font-variant-numeric:tabular-nums;user-select:none}
.b:hover{transform:scale(1.12)}
.b.wait{background:#9CA3AF;font-size:calc(var(--s) * .5)}
.b.new{animation:pop .35s cubic-bezier(.3,1.5,.5,1)}
@keyframes pop{from{transform:scale(.3);opacity:0}}`;

  root.SNIFF_CARD_CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
.card{--bg:#fff;--bg2:#F6F5FA;--line:#ECEAF2;--ink:#0F1419;--soft:#4B5563;--muted:#8B93A1;--brand:#7C5CFF;--brand2:#5B3DF0;--shadow:0 24px 64px rgba(25,15,60,.2),0 2px 10px rgba(15,20,25,.08);
position:fixed;z-index:2147483000;width:min(400px,calc(100vw - 16px));max-height:min(660px,calc(100vh - 16px));display:flex;flex-direction:column;overflow:hidden;
border-radius:18px;background:var(--bg);color:var(--ink);box-shadow:var(--shadow);border:1px solid var(--line);animation:rise .18s cubic-bezier(.2,.8,.3,1)}
.card[data-theme="dark"]{--bg:#111015;--bg2:#1A1820;--line:#2A2731;--ink:#ECECEF;--soft:#B4B4BC;--muted:#7D7D88;--shadow:0 24px 64px rgba(0,0,0,.6)}
.card.sheet{border-radius:18px 18px 0 0;border-bottom:0}
.card[hidden]{display:none}
.pro-lock{display:block;width:100%;margin:6px 0 2px;padding:10px 12px;border-radius:12px;border:1px dashed rgba(124,92,255,.5);background:rgba(124,92,255,.08);color:var(--ink);text-align:left;font:inherit;font-size:12.5px;line-height:1.4;cursor:pointer}
.pro-lock b{color:var(--brand);font-weight:750}
.pro-lock:hover{border-style:solid}
.blur{filter:blur(5px);user-select:none}
.bk.lk{border:0;font:inherit;cursor:pointer;--b:#7C5CFF}
@keyframes rise{from{opacity:0;transform:translateY(6px) scale(.985)}}
/* header: never scrolls, never touches the scrollbar */
.hd{flex:none;display:flex;align-items:center;gap:10px;padding:14px 12px 12px 16px;border-bottom:1px solid transparent;transition:border-color .2s}
.card.scrolled .hd{border-bottom-color:var(--line)}
.av{width:38px;height:38px;border-radius:50%;object-fit:cover;background:var(--line);flex:none}
.who{flex:1;min-width:0}
.who b{display:block;font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who span{display:block;font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.x{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:var(--muted);transition:background .15s,color .15s}
.x:hover{background:var(--bg2);color:var(--ink)}
.x:focus-visible,.deep:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
/* body: the only part that scrolls */
.body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 16px 16px;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
.body::-webkit-scrollbar{width:8px}
.body::-webkit-scrollbar-thumb{background:var(--line);border-radius:8px;border:2px solid var(--bg)}
.hero{display:flex;align-items:center;gap:14px}
.sc{display:flex;align-items:baseline;gap:2px;color:var(--c)}
.sc b{font-size:52px;font-weight:800;line-height:1;letter-spacing:-2px;font-variant-numeric:tabular-nums}
.sc span{font-size:15px;font-weight:600;color:var(--muted)}
.vd{display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-width:0}
.vd .lbl{font-size:15px;font-weight:700;color:var(--c)}
.bk{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:999px;font-size:12.5px;font-weight:700;color:var(--b);background:color-mix(in srgb,var(--b) 12%,transparent)}
.bk i{width:6px;height:6px;border-radius:50%;background:var(--b)}
.why{margin-top:10px;font-size:13.5px;line-height:1.55;font-weight:400;color:var(--soft)}
.cap{display:inline-block;margin-top:2px;font-size:12px;font-weight:600;color:var(--muted)}
.price{margin-top:14px;padding:12px 14px;border-radius:14px;background:color-mix(in srgb,var(--brand) 8%,var(--bg))}
.pt{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.pt span{font-size:12px;font-weight:600;color:var(--muted)}
.pt b{font-size:20px;font-weight:750;letter-spacing:-.4px}
.price dl{display:grid;grid-template-columns:1fr auto;gap:5px 12px;margin-top:8px;font-size:12.5px}
.price dt{color:var(--soft)}
.price dd{text-align:right;font-weight:650;font-variant-numeric:tabular-nums}
.price dd small{font-weight:500;color:var(--muted)}
.aud{margin-top:10px;padding:12px 14px;border-radius:14px;border:1px solid var(--line)}
.ah{font-size:12px;font-weight:600;color:var(--muted)}
.stack{display:flex;height:8px;margin-top:8px;border-radius:8px;overflow:hidden;background:var(--line);gap:2px}
.stack i{display:block;height:100%;transition:width .6s cubic-bezier(.2,.8,.3,1)}
.stack .r,.lg .r{background:#12B76A}
.stack .g,.lg .g{background:#B8B5C6}
.stack .f,.lg .f{background:#F0384A}
.lg{display:flex;gap:14px;margin-top:8px;font-size:12px;color:var(--soft)}
.lg span{display:inline-flex;align-items:center;gap:5px}
.lg i{width:7px;height:7px;border-radius:50%}
.lg b{font-weight:700;color:var(--ink)}
.lg em{font-style:normal;font-size:11.5px;color:var(--muted);margin-left:3px}
.proof{list-style:none;margin-top:6px;display:flex;flex-direction:column;gap:8px}
.proof li{padding:10px 12px;border-radius:12px;background:var(--bg2)}
.proof li.hit{background:color-mix(in srgb,#F0384A 8%,var(--bg));box-shadow:inset 3px 0 0 #F0384A}
.proof li.later{background:transparent;border:1px dashed var(--line)}
.proof p{font-size:12.5px;line-height:1.5;color:var(--soft)}
.proof p b{color:var(--ink);font-weight:650}
.hs{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.hs:empty{display:none}
.hs a{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;background:var(--bg);border:1px solid var(--line);font-size:11.5px;font-weight:600;color:var(--brand);text-decoration:none;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hs a:hover{border-color:var(--brand)}
.sec{margin:16px 0 2px;font-size:11.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:var(--muted)}
.checks{list-style:none}
.checks li{padding:10px 0;border-bottom:1px solid var(--line)}
.checks li:last-child{border-bottom:0}
.ch{display:flex;align-items:center;gap:8px}
.ch i{width:7px;height:7px;border-radius:50%;flex:none;background:var(--muted)}
.ch b{flex:1;min-width:0;font-size:13.5px;font-weight:650}
.ch .pts{font-size:12px;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums}
.ch .st{min-width:56px;text-align:right;font-size:12px;font-weight:700}
.checks li.good .ch i{background:#12B76A}.checks li.good .st{color:#12B76A}
.checks li.watch .ch i{background:#F59E0B}.checks li.watch .st{color:#D98200}
.checks li.bad .ch i{background:#F0384A}.checks li.bad .st{color:#F0384A}
.checks p{margin:3px 0 0 15px;font-size:12.5px;line-height:1.5;color:var(--soft)}
.ex{margin:8px 0 0 15px;padding:8px 10px;border-radius:10px;background:var(--bg2);font-size:12px;line-height:1.45;color:var(--soft);word-break:break-word}
.ex span{display:block;margin-bottom:2px;font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:var(--muted)}
.more{margin-top:10px;font-size:12px;color:var(--muted);line-height:1.45}
.flagline{margin-top:6px;font-size:12px;color:#F0384A}
/* footer: always visible */
.ft{flex:none;display:flex;align-items:center;gap:10px;padding:10px 12px 12px 14px;border-top:1px solid var(--line);background:var(--bg)}
.ft .sniff-dog{width:34px;height:34px;flex:none}
.fmid{flex:1;min-width:0}
.hint,.plabel{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.err{display:block;font-size:12px;color:#F0384A;line-height:1.35}
.prog{height:4px;border-radius:4px;background:var(--line);overflow:hidden;margin-top:5px}
.prog i{display:block;height:100%;background:var(--brand);border-radius:inherit;transition:width .3s}
.deep{flex:none;height:34px;padding:0 15px;border-radius:999px;font-size:13px;font-weight:700;color:#fff;background:linear-gradient(180deg,#9479FF,var(--brand2));box-shadow:0 4px 12px rgba(124,92,255,.28);white-space:nowrap}
.deep:hover{filter:brightness(1.06)}
.deep:disabled{opacity:.6;cursor:default;filter:none}
.empty{padding:20px 8px 8px;text-align:center;font-size:13px;color:var(--soft)}
.empty .sniff-dog{width:84px;height:84px}
@media (prefers-reduced-motion:reduce){.card{animation:none}}`;
})(typeof self !== 'undefined' ? self : globalThis);

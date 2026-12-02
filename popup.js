/* Sniff — toolbar popup: numbers, color legend, settings. */
const S = self.Sniff;
const $ = (id) => document.getElementById(id);
const style = document.createElement('style');
style.textContent = S.MASCOT_CSS;
document.head.appendChild(style);
$('ver').textContent = `v${S.VERSION}`;
$('dog').innerHTML = S.mascot('idle');
const dog = () => document.querySelector('#dog .sniff-dog');
let moods = ['happy', 'sus', 'shock', 'sniffing', 'idle'], mi = 0;
$('dog').addEventListener('click', () => S.setMood(dog(), moods[mi++ % moods.length]));
document.addEventListener('pointermove', (e) => S.gaze(dog(), { x: e.clientX, y: e.clientY }), { passive: true });
$('legend').innerHTML = S.VERDICTS.map((v) => `<span><i style="background:${v.color}"></i>${v.label} ${v.min ? `${v.min}+` : ''}</span>`).join('');

let settings = { ...S.DEFAULTS };
(async () => {
  const got = await chrome.storage.local.get(['sniff:settings', 'sniff:cache']);
  settings = { ...S.DEFAULTS, ...(got['sniff:settings'] || {}) };
  for (const el of document.querySelectorAll('[data-s]')) el.checked = !!settings[el.dataset.s];
  const c = got['sniff:cache'];
  if (c?.profiles?.length) {
    const res = c.profiles.map((p) => S.analyze(p, c.posts?.[p.id] || [], c.deep?.[p.id] || null));
    const set = (k, v) => { document.querySelector(`[data-k="${k}"]`).textContent = S.fmtInt(v); };
    set('total', res.length);
    set('sus', res.filter((r) => r.verdict.key === 'inflated').length);
    set('bots', res.filter((r) => ['mostlyfake', 'fake'].includes(r.verdict.key)).length);
  }
})();
document.addEventListener('change', (e) => {
  const k = e.target.dataset.s;
  if (!k) return;
  settings[k] = e.target.checked;
  chrome.storage.local.set({ 'sniff:settings': settings });
});
$('clear').addEventListener('click', async () => {
  await chrome.storage.local.remove('sniff:cache');
  for (const b of document.querySelectorAll('[data-k]')) b.textContent = '0';
});

// Store builds: which plan, and the way to Pro. Unpacked builds show nothing new.
self.SyferPro?.ready().then(async (s) => {
  if (s.tier === 'dev') return;
  const b = document.getElementById('plan');
  b.hidden = false;
  if (s.tier === 'pro') {
    b.textContent = `Sniff ${SyferPro.label()}`;
    b.disabled = true;
    return;
  }
  b.innerHTML = `Free plan · ${await SyferPro.left('deep')} of ${SyferPro.cap('deep')} deep sniffs left today · <b>Go Pro</b>`;
  b.addEventListener('click', () => SyferPro.sheet());
});

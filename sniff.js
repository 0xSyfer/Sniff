/* Sniff — on x.com: a truth score next to every profile picture, and a report card on click.
   Quick score from what X already loads (profile + posts you scroll past).
   Deep sniff: a sample of the account's followers and recent posts, on demand. */
(() => {
  'use strict';
  if (window.top !== window || window.__sniffApp) return;
  window.__sniffApp = true;

  const S = self.Sniff;
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeout = 5000, every = 150) {
    const end = Date.now() + timeout;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await wait(every);
    }
  }
  const alive = () => {
    try { return !!chrome.runtime?.id; } catch (_) { return false; }
  };
  const store = {
    get: (k) => (alive() ? chrome.storage.local.get(k).catch(() => ({})) : Promise.resolve({})),
    set: (o) => (alive() ? chrome.storage.local.set(o).catch(() => {}) : Promise.resolve()),
  };

  // ------------------------------------------------------------------ data
  let settings = { ...S.DEFAULTS };
  const profiles = new Map(); // handle (lowercase) → account
  const handleOf = new Map(); // id → handle (lowercase)
  const posts = new Map(); // id → Map(post id → post)
  const deep = new Map(); // id → { at, n, fake, sus }
  const jobs = new Map(); // handle → { label, done, total, error }
  const cache = new Map(); // handle → { key, res }

  function upsertUser(u) {
    if (!u?.id || !u.handle) return null;
    const h = u.handle.toLowerCase();
    const prev = profiles.get(h);
    const next = { ...(prev || {}), seen: Date.now() };
    for (const [k, v] of Object.entries(u)) if (v != null && v !== '' && !(k === 'automated' && !v && prev?.automated)) next[k] = v;
    profiles.set(h, next);
    handleOf.set(u.id, h);
    return h;
  }
  function addPosts(list) {
    const touched = new Set();
    for (const t of list) {
      if (!t.uid || !t.id) continue;
      let m = posts.get(t.uid);
      if (!m) posts.set(t.uid, (m = new Map()));
      if (m.has(t.id)) continue;
      m.set(t.id, t);
      if (m.size > 240) m.delete(m.keys().next().value);
      touched.add(t.uid);
    }
    return touched;
  }
  const postsOf = (id) => [...(posts.get(id)?.values() || [])];
  function result(h) {
    const p = profiles.get(h);
    if (!p) return null;
    const ps = postsOf(p.id);
    const d = deep.get(p.id) || null;
    const key = `${p.seen}|${ps.length}|${d?.at || 0}`;
    const c = cache.get(h);
    if (c && c.key === key) return c.res;
    const res = S.analyze(p, ps, d);
    cache.set(h, { key, res });
    return res;
  }

  // persisted between visits (trimmed)
  let saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const ps = [...profiles.values()].sort((a, b) => b.seen - a.seen).slice(0, 3000);
      const keepIds = new Set(ps.slice(0, 600).map((p) => p.id));
      const po = {};
      for (const id of keepIds) {
        const l = postsOf(id);
        if (l.length) po[id] = l.slice(-60);
      }
      store.set({ 'sniff:cache': { profiles: ps, posts: po, deep: Object.fromEntries([...deep].slice(-1500)) } });
    }, 3000);
  }
  async function load() {
    const got = await store.get(['sniff:cache', 'sniff:settings']);
    settings = { ...S.DEFAULTS, ...(got['sniff:settings'] || {}) };
    const c = got['sniff:cache'];
    if (!c) return;
    for (const p of c.profiles || []) {
      profiles.set(p.handle.toLowerCase(), p);
      handleOf.set(p.id, p.handle.toLowerCase());
    }
    for (const [id, l] of Object.entries(c.posts || {})) posts.set(id, new Map(l.map((t) => [t.id, t])));
    for (const [id, d] of Object.entries(c.deep || {})) deep.set(id, d);
  }

  // ------------------------------------------------------------------ messages from X's page
  let frame = null;
  let reqN = 0;
  const pending = new Map();
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || !d.__sniff || e.origin !== location.origin) return;
    const fromFrame = !!frame && e.source === frame.el.contentWindow;
    if (e.source !== window && !fromFrame) return;
    if (d.__sniff === 'data') ingest(d, fromFrame);
    else if (d.__sniff === 'res') {
      const done = pending.get(d.id);
      if (done) {
        pending.delete(d.id);
        done(d);
      }
    } else if (d.__sniff === 'frame-done' && fromFrame) frame.done = true;
  });
  function ingest(d, fromFrame) {
    const changed = new Set();
    for (const u of d.users || []) {
      const h = upsertUser(u);
      if (h) changed.add(h);
    }
    for (const id of addPosts(d.tweets || [])) {
      const h = handleOf.get(id);
      if (h) changed.add(h);
    }
    if (fromFrame && frame) {
      if (frame.want === 'users' && d.op === 'Followers') for (const u of d.users || []) if (u.id !== frame.owner) frame.items.set(u.id, u);
      if (frame.want === 'tweets' && /^UserTweets/.test(d.op)) for (const t of d.tweets || []) if (t.uid === frame.owner) frame.items.set(t.id, t);
      if (frame.want === 'replies' && d.op === 'TweetDetail') for (const t of d.tweets || []) if (t.parent === frame.owner && t.uid !== frame.exclude) frame.items.set(t.id, t);
      frame.last = Date.now();
    }
    if (changed.size) {
      for (const h of changed) refreshBadges(h);
      if (card && changed.has(card.handle)) renderCard();
      save();
    }
  }
  function gql(op, variables) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${++reqN}`;
      const t = setTimeout(() => {
        pending.delete(id);
        resolve({ status: 0, error: 'timeout' });
      }, 30000);
      pending.set(id, (r) => {
        clearTimeout(t);
        resolve(r);
      });
      window.postMessage({ __sniff: 'gql', id, op, variables }, location.origin);
    });
  }

  function v1(path, query) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${++reqN}`;
      const t = setTimeout(() => {
        pending.delete(id);
        resolve({ status: 0, error: 'timeout' });
      }, 30000);
      pending.set(id, (r) => {
        clearTimeout(t);
        resolve(r);
      });
      window.postMessage({ __sniff: 'v1', id, path, query }, location.origin);
    });
  }
  const fromV1 = (u) => ({
    id: u.id_str || String(u.id), handle: u.screen_name || '', name: u.name || '', avatar: u.profile_image_url_https || '',
    bio: u.description || '', followers: u.followers_count ?? null, following: u.friends_count ?? null, tweets: u.statuses_count ?? null,
    likes: u.favourites_count ?? null, listed: u.listed_count ?? null, created: Date.parse(u.created_at) || 0,
    verified: !!(u.verified || u.ext_is_blue_verified), defaultAvatar: !!u.default_profile_image, banner: !!u.profile_banner_url, locked: !!u.protected,
  });
  // accounts by id (X's old API first, then its data feed); missing ones are suspended or deleted
  async function lookupIds(ids) {
    const found = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const r = await v1('/i/api/1.1/users/lookup.json', { user_id: chunk.join(','), include_entities: 'false' });
      if (r.status === 200 && Array.isArray(r.json)) for (const u of r.json) found.set(String(u.id_str), fromV1(u));
      else if (r.status === 404 && r.json?.errors?.[0]?.code === 17) { /* none of them exist any more */ }
      else {
        const g = await gql('UsersByRestIds', { userIds: chunk });
        if (g.status !== 200) throw new Error(g.error || `HTTP ${g.status}`);
        for (const u of g.users || []) found.set(u.id, u);
      }
      await wait(200);
    }
    return found;
  }
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // ------------------------------------------------------------------ deep sniff
  async function frameCollect(path, want, owner, n, exclude = '') {
    while (frame) await wait(300); // one hidden frame at a time
    const el = document.createElement('iframe');
    el.src = `${path}?sniff_frame=1&sniff_n=${n}`;
    el.tabIndex = -1;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:900px;border:0;opacity:0.01;pointer-events:none;z-index:2147481000;';
    frame = { el, want, owner, exclude, items: new Map(), done: false, last: Date.now() };
    document.documentElement.appendChild(el);
    try {
      await waitFor(() => frame.done || frame.items.size >= n || (frame.items.size && Date.now() - frame.last > 12000) || (!frame.items.size && Date.now() - frame.last > 25000), 90000, 300);
      return [...frame.items.values()];
    } finally {
      el.remove();
      frame = null;
    }
  }
  async function pages(op, variables, pick, want, onProgress) {
    const out = new Map();
    let cursor = '';
    for (let i = 0; i < 10 && out.size < want; i++) {
      const r = await gql(op, { ...variables, ...(cursor ? { cursor } : {}) });
      if (r.status !== 200) throw new Error(r.error || `HTTP ${r.status}`);
      for (const x of pick(r)) out.set(x.id, x);
      // the answer also teaches Sniff about these accounts and posts
      ingest({ users: r.users, tweets: r.tweets }, false);
      onProgress(out.size);
      if (!r.bottom || r.bottom === cursor) break;
      cursor = r.bottom;
      await wait(300 + Math.random() * 300);
    }
    return [...out.values()];
  }
  // Who replies to its last posts: regulars (the same people every time) and fake-looking repliers.
  function summarizeRepliers(perPost) {
    const count = new Map(); // replier id → number of posts they replied to
    let replies = 0;
    for (const list of perPost) {
      const here = new Set();
      for (const t of list) {
        replies++;
        if (!here.has(t.uid)) {
          here.add(t.uid);
          count.set(t.uid, (count.get(t.uid) || 0) + 1);
        }
      }
    }
    const need = Math.max(2, Math.min(3, perPost.length - 1));
    const regulars = new Set([...count].filter(([, c]) => c >= need).map(([u]) => u));
    const byRegulars = perPost.flat().filter((t) => regulars.has(t.uid)).length;
    const once = [...count.values()].filter((c) => c === 1).length;
    const people = [...count.keys()].map((uid) => profiles.get(handleOf.get(uid))).filter(Boolean);
    const cls = people.length ? S.classifyFollowers(people) : { n: 0, fake: 0 };
    const ring = regulars.size ? { handles: [...regulars].map((uid) => profiles.get(handleOf.get(uid))?.handle || uid).slice(0, 8), posts: perPost.length } : null;
    return {
      ring,
      posts: perPost.length, replies, regulars: regulars.size,
      regularShare: replies ? byRegulars / replies : 0,
      newPerPost: perPost.length ? once / perPost.length : 0,
      fakeShare: cls.n ? cls.fake / cls.n : 0,
    };
  }
  // ---------- free plan (store builds only; unpacked builds have everything)
  const pro = () => !self.SyferPro || SyferPro.can();
  const lockBtn = (why, text) => `<button class="pro-lock" data-a="pro" data-why="${why}">${text} <b>Unlock with Sniff Pro →</b></button>`;

  async function deepSniff(h, manual = false) {
    const p = profiles.get(h);
    if (!p?.id || jobs.get(h)?.running) return;
    const quota = self.SyferPro ? await SyferPro.take('deep') : { ok: true };
    if (!quota.ok) {
      if (manual) SyferPro.sheet('deep');
      return;
    }
    const job = { running: true, label: 'Reading recent posts…', done: 0, total: 1 };
    jobs.set(h, job);
    renderCard();
    const step = (label, done, total) => {
      Object.assign(job, { label, done, total });
      if (card?.handle === h) renderCardProgress();
    };
    const result = { at: Date.now() };
    const errors = [];
    // 1 · recent posts and replies
    try {
      if (postsOf(p.id).length < 60) {
        const vars = { userId: p.id, count: 40, includePromotedContent: false, withCommunity: true, withVoice: true };
        try {
          await pages('UserTweetsAndReplies', vars, (r) => (r.tweets || []).filter((t) => t.uid === p.id), 80, (n) => step('Reading recent posts…', n, 80));
        } catch (_) {
          addPosts(await frameCollect(`/${p.handle}/with_replies`, 'tweets', p.id, 80));
        }
      }
    } catch (e) { errors.push(e.message); }
    // 2 · who replies to its last 5 posts
    try {
      const focal = postsOf(p.id).filter((t) => !t.reply && !t.rt).sort((a, b) => b.created - a.created).slice(0, 5);
      const perPost = [];
      for (const [i, t] of focal.entries()) {
        step('Reading who replies…', i, focal.length);
        let replies;
        try {
          const r = await gql('TweetDetail', { focalTweetId: t.id, with_rux_injections: false, rankingMode: 'Relevance', includePromotedContent: false, withCommunity: true, withQuickPromoteEligibilityTweetFields: false, withBirdwatchNotes: false, withVoice: true });
          if (r.status !== 200) throw new Error(r.error || `HTTP ${r.status}`);
          ingest({ users: r.users, tweets: r.tweets }, false);
          replies = (r.tweets || []).filter((x) => x.parent === t.id && x.uid !== p.id);
        } catch (_) {
          replies = await frameCollect(`/${p.handle}/status/${t.id}`, 'replies', t.id, 40, p.id);
        }
        perPost.push(replies);
        await wait(250 + Math.random() * 250);
      }
      if (perPost.length) result.repliers = summarizeRepliers(perPost);
    } catch (e) { errors.push(e.message); }
    // 3 · a sample of its followers: random across the whole list when X allows it, else the newest
    let sample = [];
    try {
      try {
        const ids = [];
        let cursor = '-1';
        for (let i = 0; i < 3 && cursor !== '0'; i++) { // up to the 15,000 latest followers
          const r = await v1('/i/api/1.1/followers/ids.json', { user_id: p.id, count: 5000, stringify_ids: 'true', cursor });
          if (r.status !== 200 || !r.json?.ids) throw new Error(r.error || `HTTP ${r.status}`);
          ids.push(...r.json.ids.map(String));
          cursor = r.json.next_cursor_str || '0';
          step('Picking followers at random…', ids.length, Math.min(15000, p.followers || ids.length));
        }
        const pick = shuffle(ids.slice()).slice(0, 300);
        step('Reading the followers picked…', 0, pick.length);
        const found = await lookupIds(pick);
        sample = pick.map((id) => found.get(id)).filter(Boolean);
        if (sample.length < 20) throw new Error('too few');
        Object.assign(result, { kind: 'random', pool: ids.length });
      } catch (_) {
        const vars = { userId: p.id, count: 50, includePromotedContent: false };
        try {
          sample = await pages('Followers', vars, (r) => (r.users || []).filter((u) => u.id !== p.id), 400, (n) => step('Checking its newest followers…', n, 400));
        } catch (_e) {
          step('Checking its newest followers…', 0, 300);
          sample = await frameCollect(`/${p.handle}/followers`, 'users', p.id, 300);
        }
        Object.assign(result, { kind: 'newest' });
      }
    } catch (e) { errors.push(e.message); }

    if (sample.length) {
      // 4 · follower farms: do the suspicious followers all follow the same accounts?
      let farm = null;
      const first = S.classifyFollowers(sample, Date.now(), { ordered: result.kind !== 'random' });
      try {
        const suspects = sample.filter((u) => first.fakeIds.includes(u.id) || first.unsureIds.includes(u.id)).slice(0, 16);
        const control = shuffle(sample.filter((u) => !first.fakeIds.includes(u.id) && !first.unsureIds.includes(u.id) && (u.following ?? 0) > 20)).slice(0, 8);
        if (suspects.length >= 6) {
          const follows = new Map(); // follower id → Set of followed ids
          const names = new Map();
          const checked = [...suspects, ...control];
          for (const [i, u] of checked.entries()) {
            step('Checking who those followers follow…', i, checked.length);
            const r = await gql('Following', { userId: u.id, count: 100, includePromotedContent: false });
            if (r.status !== 200) throw new Error(r.error || `HTTP ${r.status}`);
            const set = new Set();
            for (const x of r.users || []) {
              if (x.id === p.id || (x.followers ?? 0) > 2e6) continue; // the account itself and celebrities say nothing
              set.add(x.id);
              names.set(x.id, x.handle);
            }
            follows.set(u.id, set);
            await wait(250 + Math.random() * 250);
          }
          const sus = suspects.filter((u) => follows.get(u.id)?.size);
          const ctl = control.filter((u) => follows.get(u.id)?.size);
          const count = (group, id) => group.filter((u) => follows.get(u.id).has(id)).length;
          const all = new Set(sus.flatMap((u) => [...follows.get(u.id)]));
          // accounts followed by many suspects but few normal followers
          const shared = [...all].filter((id) => count(sus, id) >= Math.max(3, sus.length * 0.35) && count(ctl, id) <= Math.max(1, ctl.length * 0.15));
          if (shared.length >= 4) {
            const members = sus.filter((u) => shared.filter((id) => follows.get(u.id).has(id)).length >= 3);
            if (members.length >= 3) {
              farm = { checked: sus.length, members: members.length, ids: new Set(members.map((u) => u.id)), shared: shared.slice(0, 8).map((id) => names.get(id) || id), sharedCount: shared.length };
            }
          }
        }
      } catch (e) { errors.push(e.message); }

      const cls = S.classifyFollowers(sample, Date.now(), { ordered: result.kind !== 'random', farm: farm?.ids });
      Object.assign(result, { n: cls.n, real: cls.real, ghost: cls.ghost, fake: cls.fake });
      result.proof = { ...cls.proof, farm: farm ? { checked: farm.checked, members: farm.members, shared: farm.shared, sharedCount: farm.sharedCount } : null };

      // 5 · proof over time: accounts flagged weeks ago, how many has X suspended since?
      const prev = deep.get(p.id);
      const due = prev?.watch && Date.now() - prev.watch.at >= 21 * S.DAY;
      if (due) {
        try {
          step('Rechecking accounts flagged earlier…', 0, prev.watch.ids.length);
          const alive = await lookupIds(prev.watch.ids);
          result.recheck = { at: prev.watch.at, flagged: prev.watch.ids.length, gone: prev.watch.ids.filter((id) => !alive.has(id)).length };
        } catch (e) { errors.push(e.message); }
      } else if (prev?.recheck) result.recheck = prev.recheck;
      result.watch = !prev?.watch || due ? { at: Date.now(), ids: [...cls.fakeIds, ...cls.unsureIds].slice(0, 80) } : prev.watch;
    }

    if (result.n || result.repliers) deep.set(p.id, result);
    else job.error = 'X didn’t share this account’s followers or replies. Try again in a moment.';
    job.running = false;
    if (!job.error) jobs.delete(h);
    cache.delete(h);
    save();
    refreshBadges(h);
    renderCard();
  }

  // ------------------------------------------------------------------ badges on avatars
  const badges = new Map(); // handle → Set(host)
  function themeRing() {
    const bg = getComputedStyle(document.body).backgroundColor;
    return /rgba?\(\s*0,\s*0,\s*0|rgb\(21, 32, 43\)/.test(bg) ? bg : '#fff';
  }
  function paint(host) {
    const h = host.__handle;
    const res = result(h);
    const b = host.shadowRoot.querySelector('.b');
    const v = res?.verdict;
    b.className = `b${res ? '' : ' wait'}${host.__fresh ? ' new' : ''}`;
    host.__fresh = false;
    b.textContent = res ? String(res.score) : '…';
    b.style.setProperty('--c', v ? v.color : '#9CA3AF');
    b.style.setProperty('--ring', themeRing());
    b.title = res ? `Sniff ${res.score}/100 · ${v.label} · ${res.book.label}` : 'Sniff is waiting for this account’s data';
  }
  function refreshBadges(h) {
    for (const host of badges.get(h) || []) {
      if (host.isConnected) paint(host);
      else badges.get(h).delete(host);
    }
  }
  function attach(container) {
    container.__sniff = true;
    const h = container.dataset.testid.slice('UserAvatar-Container-'.length).toLowerCase();
    if (!h || container.closest('[data-testid="SideNav_AccountSwitcher_Button"], nav, [role="banner"]')) return;
    const w = container.getBoundingClientRect().width;
    if (w < 30) return; // tiny avatars (reply stacks…)
    const onProfile = location.pathname.toLowerCase() === `/${h}` && w > 80;
    if (onProfile ? !settings.profile : !settings.feed) return;
    const size = Math.round(Math.max(18, Math.min(onProfile ? 40 : 24, w * (onProfile ? 0.3 : 0.5))));
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.style.overflow = 'visible';
    const host = document.createElement('sniff-badge');
    host.style.cssText = `all:initial;position:absolute;right:${onProfile ? 4 : -5}px;bottom:${onProfile ? 4 : -5}px;z-index:3;`;
    host.attachShadow({ mode: 'open' }).innerHTML = `<style>${self.SNIFF_BADGE_CSS}</style><div class="b" style="--s:${size}px" role="button" tabindex="0"></div>`;
    host.__handle = h;
    host.__fresh = true;
    const open = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openCard(h, host);
    };
    host.addEventListener('click', open, true);
    host.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
    for (const t of ['mousedown', 'pointerdown', 'mouseup']) host.addEventListener(t, (e) => e.stopPropagation());
    container.appendChild(host);
    if (!badges.has(h)) badges.set(h, new Set());
    badges.get(h).add(host);
    paint(host);
    if (onProfile && settings.autoDeep && !deep.has(profiles.get(h)?.id)) setTimeout(() => deepSniff(h), 1500);
  }
  function scan() {
    for (const c of $$('[data-testid^="UserAvatar-Container-"]')) {
      if (!c.__sniff) attach(c);
    }
  }
  function clearBadges() {
    for (const set of badges.values()) for (const host of set) host.remove();
    badges.clear();
    for (const c of $$('[data-testid^="UserAvatar-Container-"]')) c.__sniff = false;
  }

  // ------------------------------------------------------------------ report card
  let C = null;
  let card = null; // { handle, anchor }
  function mountCard() {
    if (C) return;
    const host = document.createElement('sniff-card');
    host.style.cssText = 'all:initial;position:fixed;inset:auto;z-index:2147483000;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${S.MASCOT_CSS}${self.SNIFF_CARD_CSS}</style><div class="card" hidden></div>`;
    document.documentElement.appendChild(host);
    C = { host, root, el: root.querySelector('.card') };
    C.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'close') closeCard();
      if (b.dataset.a === 'deep') deepSniff(card.handle, true);
      if (b.dataset.a === 'pro') SyferPro.sheet(b.dataset.why);
    });
    C.el.addEventListener('pointermove', (e) => S.gaze(C.root.querySelector('.ft .sniff-dog'), { x: e.clientX, y: e.clientY }), { passive: true });
    document.addEventListener('mousedown', (e) => { if (card && !e.composedPath().includes(C.host) && !e.composedPath().some((n) => n.tagName === 'SNIFF-BADGE')) closeCard(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });
    addEventListener('scroll', () => { if (card) place(); }, { passive: true });
    addEventListener('resize', () => { if (card) place(); }, { passive: true });
  }
  function openCard(h, anchor) {
    mountCard();
    card = { handle: h, anchor };
    C.el.hidden = false;
    renderCard();
  }
  function closeCard() {
    card = null;
    if (C) C.el.hidden = true;
  }
  function place() {
    if (!card?.anchor?.isConnected || !C) return;
    const el = C.el;
    const sheet = innerWidth < 560;
    el.classList.toggle('sheet', sheet);
    if (sheet) {
      Object.assign(el.style, { left: '8px', right: '8px', top: 'auto', bottom: '0px', width: 'auto' });
      return;
    }
    Object.assign(el.style, { right: 'auto', bottom: 'auto', width: '' });
    const r = card.anchor.getBoundingClientRect();
    const w = el.offsetWidth || 400, hgt = el.offsetHeight || 500;
    let left = r.right + 12;
    if (left + w > innerWidth - 8) left = r.left - w - 12;
    if (left < 8) left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const top = Math.max(8, Math.min(r.top - 16, innerHeight - hgt - 8));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }
  function renderCardProgress() {
    const job = jobs.get(card?.handle);
    const p = C?.root.querySelector('.prog i');
    const l = C?.root.querySelector('.plabel');
    if (job && p) p.style.width = `${Math.min(100, (job.done / Math.max(1, job.total)) * 100)}%`;
    if (job && l) l.textContent = job.label;
  }
  const STATUS = { good: 'Good', watch: 'Watch', bad: 'Red flag' };
  const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const span = (a, b) => (day(a) === day(b) ? day(a) : `${day(a)}–${day(b)}`);
  const links = (hs = []) => `<div class="hs">${hs.filter((x) => x && !/^\d+$/.test(x)).map((x) => `<a href="https://x.com/${encodeURIComponent(x)}" target="_blank" rel="noopener">@${S.esc(x)}</a>`).join('')}</div>`;
  // what Sniff can show you, so you can check it yourself
  function proofHTML(pr) {
    if (!pr) return '';
    const items = [];
    if (pr.recheck) items.push(`<li class="${pr.recheck.gone ? 'hit' : ''}"><p><b>${S.fmtInt(pr.recheck.gone)} of the ${S.fmtInt(pr.recheck.flagged)}</b> accounts Sniff flagged on ${day(pr.recheck.at)} have since been suspended or deleted by X.</p></li>`);
    const noise = pr.serious ? '' : 'Normal background noise. ';
    if (pr.farm) items.push(`<li class="${pr.serious ? 'hit' : ''}"><p>${noise}<b>A follower farm:</b> ${pr.farm.members} of the ${pr.farm.checked} suspicious followers checked all follow the same ${pr.farm.sharedCount} accounts, which normal followers don't.</p>${links(pr.farm.shared)}</li>`);
    for (const b of (pr.batches || []).slice(0, 2)) items.push(`<li><p>${pr.farm ? '' : noise}<b>${b.count} empty accounts</b> created ${span(b.from, b.to)}: made in one batch.</p>${links(b.handles)}</li>`);
    if (pr.run) items.push(`<li><p><b>${pr.run.length} fake-looking followers in a row:</b> delivered one after another.</p>${links(pr.run.handles)}</li>`);
    if (pr.ring) items.push(`<li><p><b>${pr.ring.handles.length} accounts</b> replied to nearly every one of the last ${pr.ring.posts} posts.</p>${links(pr.ring.handles)}</li>`);
    if (!pr.farm && !(pr.batches || []).length && !pr.run && pr.examples?.length) items.push(`<li><p><b>Followers that look fake</b>, open a few and judge:</p>${links(pr.examples.slice(0, 8))}</li>`);
    if (!pr.recheck && pr.watchAt) items.push(`<li class="later"><p>Sniff will recheck the accounts it flagged after ${day(pr.watchAt + 21 * S.DAY)}: the ones X suspends confirm the verdict.</p></li>`);
    if (items.length && !pro()) return `<h4 class="sec">The proof</h4>${lockBtn('proof', `${items.length} piece${items.length > 1 ? 's' : ''} of proof you can check yourself.`)}`;
    return items.length ? `<h4 class="sec">The proof</h4><ul class="proof">${items.join('')}</ul>` : '';
  }
  function renderCard() {
    if (!card || !C) return;
    const h = card.handle;
    const p = profiles.get(h);
    const a = result(h);
    C.el.dataset.theme = themeRing() === '#fff' ? 'light' : 'dark';
    const keepScroll = C.el.querySelector('.body')?.scrollTop || 0;
    if (!p || !a) {
      C.el.innerHTML = `<header class="hd"><div class="who"><b>@${S.esc(h)}</b></div><button class="x" data-a="close" title="Close">${S.icon('x', 16)}</button></header>
<div class="body"><div class="empty">${S.mascot('sniffing')}<p>Open @${S.esc(h)}’s profile and Sniff will score it.</p></div></div>`;
      place();
      return;
    }
    const v = a.verdict, f = a.facts, job = jobs.get(h);
    const sh = f.shares;
    const w = (x) => `${Math.round(x * 1000) / 10}%`;
    const shown = a.checks.filter((c) => c.status !== 'na');
    const missing = a.checks.filter((c) => c.status === 'na');
    C.el.innerHTML = `
<header class="hd">
  <img class="av" src="${S.esc(p.avatar)}" alt="" referrerpolicy="no-referrer">
  <div class="who"><b>${S.esc(p.name || p.handle)}</b><span>@${S.esc(p.handle)} · ${S.fmtNum(p.followers)} followers</span></div>
  <button class="x" data-a="close" title="Close" aria-label="Close">${S.icon('x', 16)}</button>
</header>
<div class="body">
  <section class="hero" style="--c:${v.color}">
    <div class="sc"><b>${a.score}</b><span>/100</span></div>
    <div class="vd"><span class="lbl">${S.esc(v.label)}</span>${pro() ? `<span class="bk" style="--b:${a.book.color}"><i></i>${S.esc(a.book.label)}</span>` : '<button class="bk lk" data-a="pro" data-why="price"><i></i>Book or not? Pro</button>'}</div>
  </section>
  <p class="why">${S.esc(a.summary)}${a.capped ? ` <span class="cap">Capped at ${a.capped.at}: ${S.esc(a.capped.why)}</span>` : ''}</p>
  ${a.price && !pro() ? `<section class="price"><div class="pt"><span>Fair price per post</span><b class="blur">$000–$000</b></div>${lockBtn('price', 'The fair price, the real followers and the real views.')}</section>` : ''}
  ${a.price && pro() ? `<section class="price">
    <div class="pt"><span>Fair price per post</span><b>$${S.fmtInt(a.price.low)}–$${S.fmtInt(a.price.high)}</b></div>
    <dl>
      <dt>Real followers</dt><dd>~${S.fmtNum(a.realFollowers)} <small>of ${S.fmtNum(p.followers)}</small></dd>
      <dt>Real views / post</dt><dd>~${S.fmtNum(a.realViews)} <small>of ${S.fmtNum(f.views)}</small></dd>
      <dt>Niche</dt><dd>${S.esc(a.price.niche.label)} <small>×${a.price.niche.mult}</small></dd>
      ${a.price.auto < 1 ? `<dt>Automated</dt><dd><small>×${a.price.auto}</small></dd>` : ''}
    </dl>
  </section>` : ''}
  ${sh ? `<section class="aud">
    <div class="ah"><span>${sh.kind === 'random' ? `${S.fmtInt(sh.n)} followers picked at random` : `${S.fmtInt(sh.n)} newest followers`}</span></div>
    <div class="stack"><i class="r" style="width:${w(sh.real)}"></i><i class="g" style="width:${w(sh.ghost)}"></i><i class="f" style="width:${w(sh.fake)}"></i></div>
    <div class="lg"><span><i class="r"></i>Real <b>${S.pct(sh.real)}</b></span><span><i class="g"></i>Inactive <b>${S.pct(sh.ghost)}</b></span><span><i class="f"></i>Fake <b>${S.pct(sh.fake)}</b>${sh.margin != null && sh.margin >= 0.005 ? `<em>± ${Math.max(1, Math.round(sh.margin * 100))}%</em>` : ''}</span></div>
  </section>` : ''}
  ${proofHTML(a.proof)}
  <h4 class="sec">The checks</h4>
  <ul class="checks">${shown.map((c) => `<li class="${c.status}">
    <div class="ch"><i></i><b>${S.esc(c.name)}</b><span class="pts">${c.pts}/${c.max}</span><span class="st">${STATUS[c.status]}</span></div>
    <p>${S.esc(c.text)}</p>${c.example ? `<div class="ex"><span>${S.esc(c.example.kind)}</span>${S.esc(c.example.text)}</div>` : ''}
  </li>`).join('')}</ul>
  ${missing.length ? `<p class="more">${a.depth === 'deep' ? 'X didn’t share enough for' : 'Deep sniff adds'}: ${missing.map((c) => S.esc(c.name)).join(' · ')}</p>` : ''}
  ${a.flags.length ? `<p class="flagline">${a.flags.map(S.esc).join(' · ')}</p>` : ''}
</div>
<footer class="ft">${S.mascot(job?.running ? 'sniffing' : S.moodFor(v))}
  <div class="fmid">${job?.running ? '<span class="plabel"></span><div class="prog"><i style="width:0"></i></div>' : job?.error ? `<span class="err">${S.esc(job.error)}</span>` : `<span class="hint">${a.depth === 'deep' ? 'Full audit' : 'Quick score'}</span>`}</div>
  <button class="deep" data-a="deep" ${job?.running ? 'disabled' : ''}>${job?.running ? 'Sniffing…' : a.depth === 'deep' ? 'Sniff again' : 'Deep sniff'}</button>
</footer>`;
    const body = C.el.querySelector('.body');
    body.scrollTop = keepScroll;
    body.addEventListener('scroll', () => C.el.classList.toggle('scrolled', body.scrollTop > 2), { passive: true });
    renderCardProgress();
    place();
  }

  // ------------------------------------------------------------------ boot
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !ch['sniff:settings']) return;
    settings = { ...S.DEFAULTS, ...(ch['sniff:settings'].newValue || {}) };
    clearBadges();
    scan();
  });
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg?.type === 'sniff:stats') {
      const all = [...profiles.keys()].map(result).filter(Boolean);
      reply({ ok: true, total: all.length, bots: all.filter((r) => ['mostlyfake', 'fake'].includes(r.verdict.key)).length, sus: all.filter((r) => r.verdict.key === 'inflated').length });
    }
    return false;
  });

  let scanT = 0;
  const observer = new MutationObserver(() => {
    if (!scanT) scanT = setTimeout(() => { scanT = 0; scan(); }, 250);
  });
  (async () => {
    await load();
    scan();
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
  })();
})();

/* Sniff — runs in X's own page (MAIN world), and in Sniff's hidden frame.
   Reads the accounts and posts X already loads (feed, profiles, lists): no extra request for that.
   For a deep sniff it can ask X for an account's followers and posts (allow-listed, x.com only),
   or open them in a hidden frame that scrolls by itself. Session headers stay in this tab. */
(() => {
  if (window.__sniffInjected) return;
  window.__sniffInjected = true;

  const FRAME = window.top !== window && /[?&]sniff_frame=1/.test(location.search);
  const FRAME_WANT = Number(new URLSearchParams(location.search).get('sniff_n')) || 200;
  const post = (m) => {
    try { (FRAME ? window.top : window).postMessage(m, location.origin); } catch (_) { /* ignore */ }
  };

  // ---- session headers, operation ids, feature flags seen in X's own calls
  const H = {};
  const KEEP = ['authorization', 'x-csrf-token', 'x-twitter-active-user', 'x-twitter-auth-type', 'x-twitter-client-language'];
  const take = (k, v) => {
    k = String(k).toLowerCase();
    if (v && KEEP.includes(k)) H[k] = String(v);
  };
  const readHeaders = (hs) => {
    if (!hs) return;
    if (typeof Headers !== 'undefined' && hs instanceof Headers) hs.forEach((v, k) => take(k, v));
    else if (Array.isArray(hs)) hs.forEach(([k, v]) => take(k, v));
    else for (const k of Object.keys(hs)) take(k, hs[k]);
  };
  const OPS = {}, OPFEAT = {}, FEAT = {};
  function noteGraphql(url) {
    const m = url.match(/\/graphql\/([\w-]+)\/(\w+)/);
    if (!m) return;
    OPS[m[2]] = m[1];
    try {
      const f = new URL(url, location.origin).searchParams.get('features');
      if (f) {
        const o = JSON.parse(f);
        OPFEAT[m[2]] = o;
        Object.assign(FEAT, o);
      }
    } catch (_) { /* ignore */ }
  }

  // ---- reading X's answers: accounts + posts
  const num = (...v) => {
    for (const x of v) {
      if (typeof x === 'number' && Number.isFinite(x)) return x;
      if (typeof x === 'string' && /^\d+$/.test(x)) return Number(x);
    }
    return null;
  };
  // X moves account fields around between versions: look for them by name, a few levels deep.
  const SKIP = new Set(['user_results', 'tweet_results', 'affiliates_highlighted_label', 'highlighted_label', 'professional', 'tipjar_settings', 'legacy_extended_profile']);
  function dig(n, names, kind = 'number', depth = 0) {
    if (!n || typeof n !== 'object' || depth > 3) return null;
    for (const k of names) {
      const v = n[k];
      if (kind === 'number' && typeof v === 'number' && Number.isFinite(v)) return v;
      if (kind === 'number' && typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
      if (kind === 'string' && typeof v === 'string' && v) return v;
      if (kind === 'bool' && typeof v === 'boolean') return v;
    }
    for (const [k, v] of Object.entries(n)) {
      if (SKIP.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const r = dig(v, names, kind, depth + 1);
      if (r != null) return r;
    }
    return null;
  }
  function user(n) {
    const L = n.legacy || {}, c = n.core || {}, rc = n.relationship_counts || {};
    const avatar = n.avatar?.image_url || L.profile_image_url_https || '';
    let labels = '';
    try { labels = JSON.stringify([n.affiliates_highlighted_label, n.highlighted_label, n.automated_label, n.parody_commentary_fan_label]); } catch (_) { /* ignore */ }
    return {
      id: n.rest_id,
      handle: c.screen_name || L.screen_name || '',
      name: c.name || L.name || '',
      avatar,
      bio: n.profile_bio?.description ?? L.description ?? '',
      followers: num(L.followers_count, rc.followers) ?? dig(n, ['followers_count', 'followers']),
      following: num(L.friends_count, rc.following) ?? dig(n, ['friends_count', 'following_count']),
      tweets: num(L.statuses_count, n.tweet_counts?.tweets) ?? dig(n, ['statuses_count', 'tweets_count', 'tweet_count']),
      likes: num(L.favourites_count) ?? dig(n, ['favourites_count', 'likes_count']),
      listed: num(L.listed_count) ?? dig(n, ['listed_count']),
      media: num(L.media_count) ?? dig(n, ['media_count']),
      created: Date.parse(c.created_at || L.created_at || dig(n, ['created_at'], 'string') || '') || 0,
      banner: !!(L.profile_banner_url || dig(n, ['profile_banner_url', 'banner_url'], 'string')),
      verified: !!(n.is_blue_verified || L.verified || n.verification?.verified),
      vtype: L.verified_type || n.verification?.verified_type || '',
      locked: !!(n.privacy?.protected ?? L.protected),
      defaultAvatar: !!(L.default_profile_image ?? dig(n, ['default_profile_image'], 'bool') ?? /default_profile/.test(avatar)),
      automated: /Automated/i.test(labels),
    };
  }
  function tweet(n) {
    const L = n.legacy || {};
    const author = n.core?.user_results?.result;
    return {
      id: n.rest_id,
      uid: L.user_id_str || author?.rest_id || '',
      created: Date.parse(L.created_at) || 0,
      reply: !!L.in_reply_to_status_id_str && L.in_reply_to_user_id_str !== (L.user_id_str || author?.rest_id), // replying to yourself = a thread, still an original
      parent: L.in_reply_to_status_id_str || '',
      rt: !!L.retweeted_status_result,
      quote: !!L.is_quote_status,
      likes: num(L.favorite_count),
      replies: num(L.reply_count),
      rts: num(L.retweet_count),
      quotes: num(L.quote_count),
      links: (L.entities?.urls || []).map((u) => u.expanded_url || u.url).filter(Boolean).slice(0, 5),
      views: num(n.views?.count),
      text: String(n.note_tweet?.note_tweet_results?.result?.text || L.full_text || '').slice(0, 300),
    };
  }
  function parse(json) {
    const users = [], tweets = [];
    let bottom = '';
    (function walk(n, d) {
      if (!n || typeof n !== 'object' || d > 50) return;
      if (Array.isArray(n)) {
        for (const x of n) walk(x, d + 1);
        return;
      }
      if (n.__typename === 'TweetWithVisibilityResults' && n.tweet) return walk(n.tweet, d + 1);
      if (n.__typename === 'Tweet' && n.rest_id && n.legacy) {
        tweets.push(tweet(n));
        const a = n.core?.user_results?.result;
        if (a?.rest_id) users.push(user(a));
        walk(n.quoted_status_result, d + 1);
        walk(n.legacy.retweeted_status_result, d + 1);
        return;
      }
      if (n.__typename === 'User' && n.rest_id && (n.legacy || n.core)) {
        users.push(user(n));
        return;
      }
      if (n.cursorType === 'Bottom' && n.value) bottom = n.value;
      else if (typeof n.entryId === 'string' && n.entryId.startsWith('cursor-bottom') && n.content?.value) bottom = n.content.value;
      else if (typeof n.entry_id_to_replace === 'string' && n.entry_id_to_replace.startsWith('cursor-bottom') && n.entry?.content?.value) bottom = n.entry.content.value;
      for (const k of Object.keys(n)) walk(n[k], d + 1);
    })(json, 0);
    return { users, tweets, bottom };
  }
  const varsOf = (url) => {
    try { return JSON.parse(new URL(url, location.origin).searchParams.get('variables') || '{}'); } catch (_) { return {}; }
  };

  let frameSeen = 0, frameLast = 0;
  function onGraphql(url, json) {
    const op = (url.match(/\/graphql\/[\w-]+\/(\w+)/) || [])[1] || '';
    const { users, tweets, bottom } = parse(json);
    if (!users.length && !tweets.length) return;
    const v = varsOf(url);
    if (FRAME && /^(Followers|UserTweetsAndReplies|UserTweets|TweetDetail)$/.test(op)) {
      frameSeen += op === 'Followers' ? users.length : tweets.length;
      frameLast = Date.now();
    }
    post({ __sniff: 'data', op, owner: String(v.userId || ''), users, tweets, end: !bottom, frame: FRAME });
  }

  const isApi = (u) => /\/i\/api\//.test(u);
  const isGraphql = (u) => /\/i\/api\/graphql\//.test(u);
  const ofetch = window.fetch;
  window.fetch = function (input, init) {
    const p = ofetch.apply(this, arguments);
    try {
      const url = typeof input === 'string' ? input : input?.url || String(input || '');
      if (isApi(url)) {
        readHeaders(init?.headers);
        if (typeof Request !== 'undefined' && input instanceof Request) readHeaders(input.headers);
      }
      if (isGraphql(url)) {
        noteGraphql(url);
        p.then((r) => r.clone().json()).then((j) => onGraphql(url, j)).catch(() => {});
      }
    } catch (_) { /* never break X */ }
    return p;
  };
  const XO = XMLHttpRequest.prototype.open, XH = XMLHttpRequest.prototype.setRequestHeader, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) {
    this.__sniffUrl = String(url || '');
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    try { if (isApi(this.__sniffUrl || '')) take(k, v); } catch (_) { /* ignore */ }
    return XH.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    const url = this.__sniffUrl || '';
    if (isGraphql(url)) {
      noteGraphql(url);
      this.addEventListener('load', () => {
        try { onGraphql(url, typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText)); } catch (_) { /* ignore */ }
      });
    }
    return XS.apply(this, arguments);
  };

  // ---- hidden frame: scroll followers / posts until Sniff has enough
  if (FRAME) {
    let idle = 0, last = 0;
    let flip = false;
    const t = setInterval(() => {
      if (!frameSeen) return;
      const el = document.scrollingElement || document.documentElement;
      flip = !flip;
      // alternate a big jump to the end and a small step back, so X's "load more" marker comes into view
      el.scrollTop = flip ? el.scrollHeight : Math.max(0, el.scrollHeight - innerHeight * 1.6);
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: 900, bubbles: true }));
      window.dispatchEvent(new Event('scroll'));
      idle = frameSeen === last && Date.now() - frameLast > 1500 ? idle + 1 : 0;
      last = frameSeen;
      if (frameSeen >= FRAME_WANT || idle >= 16) {
        clearInterval(t);
        post({ __sniff: 'frame-done', count: frameSeen });
      }
    }, 500);
  }

  // ---- calls for Sniff's content script
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function session() {
    for (let i = 0; i < 80 && !H.authorization; i++) await sleep(100);
    if (!H.authorization) return null;
    const ct0 = (document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/) || [])[1] || H['x-csrf-token'] || '';
    return { authorization: H.authorization, 'x-csrf-token': ct0, 'x-twitter-active-user': 'yes', 'x-twitter-auth-type': H['x-twitter-auth-type'] || 'OAuth2Session', 'x-twitter-client-language': H['x-twitter-client-language'] || 'en', 'content-type': 'application/json' };
  }
  const bundles = new Map();
  async function operation(name) {
    if (OPS[name]) return { qid: OPS[name], switches: null };
    const urls = new Set();
    for (const s of document.scripts) if (/client-web/.test(s.src || '')) urls.add(s.src);
    for (const e of performance.getEntriesByType('resource')) if (/abs\.twimg\.com\/responsive-web\/client-web.*\.js/.test(e.name)) urls.add(e.name);
    const re = new RegExp(`queryId:"([\\w-]+)",operationName:"${name}",operationType:"\\w+",metadata:\\{featureSwitches:\\[([^\\]]*)\\]`);
    for (const u of [...urls].sort((a, b) => /\/main\./.test(b) - /\/main\./.test(a))) {
      let text = bundles.get(u);
      if (text == null) {
        try { text = await (await ofetch.call(window, u)).text(); } catch (_) { text = ''; }
        bundles.set(u, text);
      }
      const m = text.match(re);
      if (m) {
        OPS[name] = m[1];
        return { qid: m[1], switches: m[2].split(',').map((s) => s.replace(/["\s]/g, '')).filter(Boolean) };
      }
    }
    return null;
  }
  const ALLOWED_OPS = new Set(['Followers', 'Following', 'UserTweetsAndReplies', 'UserTweets', 'UserByScreenName', 'TweetDetail', 'UsersByRestIds']);
  // X's older web API: the full list of follower ids (for a random sample) and accounts by id
  const ALLOWED_V1 = /^\/i\/api\/1\.1\/(followers\/ids|users\/lookup)\.json$/;
  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || FRAME || (e.data.__sniff !== 'gql' && e.data.__sniff !== 'v1')) return;
    const d = e.data;
    const reply = (o) => window.postMessage({ __sniff: 'res', id: d.id, ...o }, location.origin);
    if (d.__sniff === 'v1' ? !ALLOWED_V1.test(d.path || '') : !ALLOWED_OPS.has(d.op)) return reply({ status: 0, error: 'blocked' });
    const headers = await session();
    if (!headers) return reply({ status: 0, error: 'no session' });
    if (d.__sniff === 'v1') {
      try {
        const r = await ofetch.call(window, `${d.path}?${new URLSearchParams(d.query || {})}`, { headers, credentials: 'include' });
        const json = await r.json().catch(() => null);
        return reply({ status: r.status, json, error: json?.errors?.[0]?.message || '' });
      } catch (err) {
        return reply({ status: 0, error: String(err?.message || err) });
      }
    }
    const op = await operation(d.op);
    if (!op) return reply({ status: 0, error: 'unknown operation' });
    const features = op.switches ? Object.fromEntries(op.switches.map((k) => [k, FEAT[k] ?? false])) : OPFEAT[d.op] || FEAT;
    const url = `/i/api/graphql/${op.qid}/${d.op}?${new URLSearchParams({ variables: JSON.stringify(d.variables || {}), features: JSON.stringify(features) })}`;
    try {
      const r = await ofetch.call(window, url, { headers, credentials: 'include' });
      const json = await r.json().catch(() => null);
      if (r.status === 200 && json) return reply({ status: 200, ...parse(json) });
      reply({ status: r.status, error: json?.errors?.[0]?.message || '' });
    } catch (err) {
      reply({ status: 0, error: String(err?.message || err) });
    }
  });
})();

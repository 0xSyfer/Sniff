/* Sniff — shared code: account model, the scoring engine, formatting, Sniff the beagle, icons. */
(function (root) {
  'use strict';

  const VERSION = '1.4.0';
  const DAY = 86400000;
  const DEFAULTS = { feed: true, profile: true, autoDeep: false };

  // ---------- formatting
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function fmtNum(n, d = 1) {
    if (n == null || Number.isNaN(n)) return '–';
    const a = Math.abs(n);
    if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : d).replace(/\.0$/, '')}M`;
    if (a >= 1e4) return `${Math.round(n / 1e3)}K`;
    if (a >= 1e3) return `${(n / 1e3).toFixed(d).replace(/\.0$/, '')}K`;
    if (a < 10 && a % 1) return n.toFixed(1).replace(/\.0$/, '');
    return String(Math.round(n));
  }
  const fmtInt = (n) => Math.round(Number(n || 0)).toLocaleString('en-US');
  const pct = (x) => `${Math.round(x * 100)}%`;
  function fmtAge(days) {
    if (days == null) return '–';
    if (days < 1) return 'today';
    if (days < 60) return `${Math.round(days)} days`;
    const months = Math.round(days / 30.44);
    if (months < 24) return `${months} months`;
    const y = Math.floor(months / 12), m = months % 12;
    return m ? `${y}y ${m}m` : `${y} years`;
  }
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const median = (a) => {
    if (!a.length) return null;
    const s = a.slice().sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // ---------- niches (fair-price multiplier) and ads
  const NICHES = [
    { key: 'crypto', label: 'Crypto', mult: 0.56, re: /\b(crypto|bitcoin|btc|eth|ethereum|solana|defi|nfts?|web3|memecoins?|altcoins?|airdrops?|tokens?|onchain|degen|dex|pump\.fun)\b|\$[A-Z]{2,10}\b/gi },
    { key: 'ai', label: 'AI & tech', mult: 1.2, re: /\b(ai|llms?|gpt|startups?|saas|developers?|coding|software|tech|founders?|devtools|machine learning|open source)\b/gi },
    { key: 'finance', label: 'Finance', mult: 1.3, re: /\b(stocks?|trading|forex|options|investing|investors?|finance|markets?|equities|dividends?|macro|earnings)\b/gi },
    { key: 'gaming', label: 'Gaming', mult: 0.9, re: /\b(gaming|gamers?|twitch|esports?|fortnite|valorant|minecraft|playstation|xbox|nintendo|steam)\b/gi },
    { key: 'sports', label: 'Sports', mult: 0.9, re: /\b(football|soccer|nba|nfl|ufc|f1|basketball|tennis|premier league)\b/gi },
    { key: 'news', label: 'News & politics', mult: 0.8, re: /\b(breaking|politics|elections?|government|president|senate|congress|policy)\b/gi },
    { key: 'lifestyle', label: 'Lifestyle', mult: 1.0, re: /\b(fashion|beauty|travel|fitness|food|lifestyle|wellness|skincare|recipes?)\b/gi },
  ];
  function nicheOf(p, posts) {
    let best = { key: 'general', label: 'General', mult: 1 }, top = 1;
    const text = posts.slice(0, 60).map((t) => t.text).join(' ');
    for (const n of NICHES) {
      const hits = (String(p.bio || '').match(n.re) || []).length * 3 + (text.match(n.re) || []).length;
      if (hits > top) { top = hits; best = n; }
    }
    return best;
  }
  const CALL = /\b0x[a-fA-F0-9]{40}\b|\b(ca|contract)\s*[:：]\s*\S{20,}|pump\.fun\/|dexscreener\.com\/|\$[A-Z]{2,10}\b[^\n]{0,80}\b(buy|ape|aped|moon|send(ing)?|100x|10x|gem|call|entry|long)\b|\b(100x|1000x|next gem|aping)\b/i;
  const AD = /#ad\b|#sponsored|#partner|\bsponsored\b|\bpaid partnership\b|\bin partnership with\b|\buse (my )?code\b|\bpromo code\b|\bdiscount code\b|\blink in bio\b|\bsign up (now|here|today)\b|\btry it (here|now|out here)\b|\bjoin (now|here|today)\b|\bairdrop\b|\bwhitelist\b|\bpresale\b|\bgiveaway\b/i;
  function adKind(t) {
    const text = `${t.text || ''} ${(t.links || []).join(' ')}`;
    if (CALL.test(text)) return 'call';
    if (AD.test(text) || (t.links || []).some((l) => /utm_|ref=|bit\.ly\/|linktr\.ee\//i.test(l))) return 'ad';
    return '';
  }

  // ---------- verdicts
  const VERDICTS = [
    { min: 80, key: 'real', label: 'Real audience', color: '#12B76A' },
    { min: 65, key: 'mostly', label: 'Mostly real', color: '#7CC419' },
    { min: 40, key: 'inflated', label: 'Inflated numbers', color: '#FF6A2B' },
    { min: 20, key: 'mostlyfake', label: 'Mostly fake', color: '#F0384A' },
    { min: 0, key: 'fake', label: 'Fake', color: '#D92D3F' },
  ];
  const verdictOf = (score) => VERDICTS.find((v) => score >= v.min) || VERDICTS[VERDICTS.length - 1];
  const BOOK = {
    book: { label: 'Book', color: '#12B76A' },
    negotiate: { label: 'Negotiate', color: '#F59E0B' },
    dont: { label: 'Don’t book', color: '#F0384A' },
    small: { label: 'Too small', color: '#8B98A5' },
  };
  // views a healthy account gets per post, as a share of its followers (~9% at 1K, ~4.6% at 15K, ~2.8% at 100K)
  const expectedReach = (f) => clamp(0.09 * Math.pow(Math.max(1, f) / 1000, -0.25), 0.012, 0.16);
  const pct1 = (x) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function nicePrice(x) {
    const step = x < 20 ? 1 : x < 100 ? 5 : x < 1000 ? 10 : 50;
    return Math.max(1, Math.round(x / step) * step);
  }

  // ---------- followers: real, inactive (ghost) or fake (bought / bot)
  // Bought followers are cheap accounts that follow thousands of people, have almost no followers,
  // were created recently, often in batches (same creation day), and arrive one after another.
  // Inactive real people (lurkers) follow few accounts and are older: they are "ghosts", not fakes.
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  const GENERATED = /^[a-z]+_?\d{5,}$|^[a-z]{1,3}\d{6,}$|\d{8,}$/i; // X's default @handles (Name12345678)
  function fakeLogit(u, now) {
    const f = u.followers, g = u.following, t = u.tweets, l = u.likes;
    const age = u.created ? (now - u.created) / DAY : null;
    let x = -2;
    if (g != null && f != null) {
      if (g >= 1000 && f < 30) x += 2.2;
      else if (g >= 300 && f < g * 0.05) x += 1.4;
      else if (g < 150) x -= 0.8; // bots follow a lot of people; lurkers don't
    }
    if (age != null) x += age < 30 ? 1.6 : age < 120 ? 1 : age < 365 ? 0.4 : age > 3 * 365 ? -1.2 : 0;
    if (u.defaultAvatar) x += 1.2;
    if (u.banner === false) x += 0.5;
    if (!String(u.bio || '').trim()) x += 0.4;
    if (GENERATED.test(u.handle || '')) x += 0.7;
    if (t != null && t <= 1) x += 0.6;
    if (l != null && l <= 1 && (g ?? 0) >= 200) x += 0.6;
    if (f != null && f >= 100) x -= 1.5;
    if (f != null && f >= 1000) x -= 1.5;
    if (t != null && t >= 200) x -= 1.2;
    if (u.listed >= 1) x -= 0.8;
    return x;
  }
  /** Sorts a sample of followers into real / inactive / fake, and keeps the proof.
   *  opts.farm: ids of followers caught following the same accounts as many others (a follower farm)
   *  opts.ordered: the sample is in follow order (so "one after another" means something) */
  function classifyFollowers(sample, now = Date.now(), opts = {}) {
    const list = sample.filter((u) => u && u.id);
    const x = list.map((u) => fakeLogit(u, now));
    const handle = (u) => u.handle || u.id;
    // batches: several weak accounts created within a day or two of each other
    const weak = (u) => (u.followers ?? 0) < 30 && (u.tweets ?? 0) < 20;
    const day = (u) => (u.created ? Math.floor(u.created / DAY) : null);
    const byDay = new Map();
    list.forEach((u) => { if (weak(u) && day(u) != null) byDay.set(day(u), (byDay.get(day(u)) || 0) + 1); });
    const need = Math.max(3, Math.round(list.length * 0.02)); // a few same-day signups happen by chance in a big sample
    list.forEach((u, i) => {
      const d = day(u);
      if (d == null || !weak(u)) return;
      const near = (byDay.get(d - 1) || 0) + (byDay.get(d) || 0) + (byDay.get(d + 1) || 0);
      if (near >= need) x[i] += 1.5;
    });
    const batches = [];
    const days = [...byDay.keys()].sort((a, b) => a - b);
    for (let i = 0; i < days.length;) { // group consecutive days
      let j = i;
      while (j + 1 < days.length && days[j + 1] - days[j] <= 1) j++;
      const from = days[i], to = days[j];
      const members = list.filter((u) => weak(u) && day(u) >= from && day(u) <= to);
      if (members.length >= Math.max(5, Math.round(list.length * 0.03))) batches.push({ from: from * DAY, to: to * DAY, count: members.length, handles: members.slice(0, 12).map(handle) });
      i = j + 1;
    }
    batches.sort((a, b) => b.count - a.count);
    // runs: bought followers are delivered one after another (the list is in follow order)
    let run = [], longest = [];
    const flush = () => {
      if (run.length >= 5) run.forEach((i) => { x[i] += 0.7; });
      if (run.length > longest.length) longest = run;
      run = [];
    };
    if (opts.ordered !== false) {
      x.forEach((v, i) => { if (sigmoid(v) >= 0.5) run.push(i); else flush(); });
      flush();
    }
    if (opts.farm) list.forEach((u, i) => { if (opts.farm.has(u.id)) x[i] += 2.5; });
    let fake = 0, ghost = 0, real = 0;
    const fakeIds = [], unsureIds = [], examples = [];
    list.forEach((u, i) => {
      const p = sigmoid(x[i]);
      if (p >= 0.6) {
        fake++;
        fakeIds.push(u.id);
        if (examples.length < 12) examples.push(handle(u));
      } else if (p >= 0.4) {
        fake += 0.5;
        ghost += 0.5; // unsure: half and half
        unsureIds.push(u.id);
      } else if ((u.tweets != null && u.tweets <= 5) || ((u.followers ?? 0) < 5 && (u.tweets ?? 0) < 20)) ghost++;
      else real++;
    });
    return {
      n: list.length, real, ghost, fake, fakeIds, unsureIds,
      proof: {
        batches: batches.slice(0, 3),
        run: longest.length >= 5 ? { length: longest.length, handles: longest.slice(0, 12).map((i) => handle(list[i])) } : null,
        examples,
      },
    };
  }
  // 95% margin of error of a share measured on n accounts out of N
  function margin(p, n, N = Infinity) {
    if (!n) return null;
    const fpc = Number.isFinite(N) && N > n ? Math.sqrt((N - n) / (N - 1)) : Number.isFinite(N) ? 0 : 1;
    return 1.96 * Math.sqrt((p * (1 - p)) / n) * fpc;
  }

  // ---------- posts sample → activity patterns
  const norm = (t) => String(t || '').toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/@\w+/g, '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
  function patterns(tweets) {
    const own = tweets.filter((t) => t.created).sort((a, b) => b.created - a.created);
    if (own.length < 6) return null;
    const span = Math.max(0.5, (own[0].created - own[own.length - 1].created) / DAY);
    const replies = own.filter((t) => t.reply).length;
    const originals = own.filter((t) => !t.reply && !t.rt);
    const hours = new Array(24).fill(0);
    for (const t of own) hours[new Date(t.created).getHours()]++;
    let quiet = 0, run = 0; // longest run of silent hours on the 24h clock
    for (let i = 0; i < 48; i++) {
      if (hours[i % 24] === 0) quiet = Math.max(quiet, Math.min(24, ++run));
      else run = 0;
    }
    const gaps = [];
    for (let i = 0; i < own.length - 1; i++) gaps.push((own[i].created - own[i + 1].created) / 1000);
    const mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, gaps.length));
    const texts = own.map((t) => norm(t.text)).filter((t) => t.length > 12);
    const dup = texts.length ? 1 - new Set(texts).size / texts.length : 0;
    return {
      n: own.length, span, replies, replyShare: replies / own.length,
      perDay: own.length / span, repliesPerDay: replies / span,
      hours, activeHours: hours.filter(Boolean).length, quiet,
      cv: gaps.length >= 10 && mean > 0 ? sd / mean : null,
      bursts: gaps.filter((g) => g < 20).length,
      dup,
      likes: median(originals.map((t) => t.likes ?? 0)),
      views: median(originals.map((t) => t.views).filter((v) => v != null)),
      originals: originals.length,
    };
  }

  /** The audit.
   *  p      account (see inject.js)
   *  tweets its posts Sniff has seen (feed, profile, deep sniff), with views / likes / replies
   *  deep   deep sniff: { n, real, ghost, fake } for its newest followers, and repliers: { posts, replies, regulars, regularShare, newPerPost, fakeShare } */
  function analyze(p, tweets = [], deep = null, now = Date.now()) {
    const f = p.followers || 0;
    const age = p.created ? Math.max(1, (now - p.created) / DAY) : null;
    const ppd = age && p.tweets != null ? p.tweets / age : null;
    const own = tweets.filter((t) => t.created).sort((a, b) => b.created - a.created);
    const pat = patterns(own);
    const originals = own.filter((t) => !t.reply && !t.rt).slice(0, 40);
    const seen = originals.filter((t) => t.views > 0);
    const checks = [];
    const add = (key, name, max, pts, status, text, extra = {}) => checks.push({ key, name, max, pts, status, text, ...extra });
    const na = (key, name, max, text) => checks.push({ key, name, max, pts: 0, status: 'na', text });
    const grade = (s, max) => (s === 'good' ? max : s === 'watch' ? Math.round(max * 0.6) : Math.round(max * 0.2));

    // 1 · posting rhythm
    const labelled = !!p.automated;
    const sleepless = !!(pat && pat.n >= 20 && pat.span >= 1.5 && pat.quiet < 3);
    const automated = labelled || (ppd != null && ppd > 72) || sleepless;
    if (ppd == null && !pat) na('rhythm', 'Posting rhythm', 10, 'Not enough of its activity seen yet.');
    else {
      const bits = [];
      if (ppd != null) bits.push(`${fmtNum(ppd)} posts a day over ${fmtAge(age)}`);
      if (pat && pat.n >= 20 && pat.span >= 1.5) bits.push(`${pat.quiet}h of quiet a day`);
      const s = automated ? 'bad' : (ppd != null && ppd > 30) || (pat && pat.n >= 20 && pat.span >= 1.5 && pat.quiet < 5) ? 'watch' : 'good';
      add('rhythm', 'Posting rhythm', 10, s === 'good' ? 10 : s === 'watch' ? 5 : 0, s,
        `${cap(bits.join(', '))}. ${labelled ? 'X itself labels it as automated.' : s === 'bad' ? 'No person keeps that up: it’s automated.' : s === 'watch' ? 'Very heavy, but possible for a person.' : 'A human pace, with time off to sleep.'}`);
    }

    // 2 · real reach per post
    const mViews = median(seen.map((t) => t.views));
    const exp = expectedReach(f);
    let rel = null;
    if (seen.length >= 5 && f >= 50) {
      const ratio = mViews / f;
      rel = ratio / exp;
      const s = rel >= 1 ? 'good' : rel >= 0.6 ? 'watch' : 'bad';
      add('reach', 'Real reach per post', 20, rel >= 1 ? 20 : rel >= 0.6 ? 15 : rel >= 0.3 ? 8 : 3, s,
        `A typical post gets ~${fmtNum(mViews)} views, ${pct1(ratio)} of ${fmtNum(f)} followers. ${s === 'good' ? `In line with the ~${pct1(exp)} healthy accounts this size get.` : `Below the ~${pct1(exp)} healthy accounts this size get: part of the audience never sees the posts.`}`);
    } else na('reach', 'Real reach per post', 20, 'Needs a few of its posts with view counts.');

    // 3 · engagement rate
    let eng = null;
    if (seen.length >= 5) {
      eng = median(seen.map((t) => ((t.likes || 0) + (t.replies || 0) + (t.rts || 0) + (t.quotes || 0)) / t.views));
      const s = eng >= 0.008 && eng <= 0.08 ? 'good' : eng >= 0.003 ? 'watch' : 'bad';
      add('eng', 'Engagement rate', 10, grade(s, 10), s,
        `${pct1(eng)} of viewers like, reply or repost (the X norm is about 1%). ${eng > 0.08 ? 'Unusually high: worth checking who engages.' : s === 'good' ? 'An audience that answers.' : s === 'watch' ? 'A quiet audience.' : 'Almost nobody reacts: the views don’t look human.'}`);
    } else na('eng', 'Engagement rate', 10, 'Needs a few of its posts with view counts.');

    // 4 · replies vs likes
    const sumLikes = originals.reduce((a, t) => a + (t.likes || 0), 0);
    const sumReplies = originals.reduce((a, t) => a + (t.replies || 0), 0);
    if (originals.length >= 5 && sumLikes >= 20) {
      const r = (sumReplies / sumLikes) * 100;
      const s = r >= 6 && r <= 50 ? 'good' : (r >= 3 && r < 6) || (r > 50 && r <= 90) ? 'watch' : 'bad';
      add('rvl', 'Replies vs likes', 20, grade(s, 20), s,
        `${Math.round(r)} replies per 100 likes on a typical post. ${s === 'good' ? 'People actually talk back: real accounts land at 6–50.' : r < 6 ? 'Likes without conversation: a sign of bought likes.' : 'More talk than likes: typical of reply rings and engagement pods.'}`);
    } else na('rvl', 'Replies vs likes', 20, 'Needs a few of its posts with likes.');

    // 5 · who replies (deep sniff)
    const rp = deep?.repliers;
    if (rp && rp.replies >= 6) {
      const s = rp.regularShare < 0.25 && rp.fakeShare < 0.2 ? 'good' : rp.regularShare < 0.5 && rp.fakeShare < 0.4 ? 'watch' : 'bad';
      add('who', 'Who replies', 20, grade(s, 20), s,
        `${rp.regulars ? `On the last ${rp.posts} posts, ${pct(rp.regularShare)} of replies come from ${rp.regulars} regular${rp.regulars === 1 ? '' : 's'} who reply nearly every time` : `No regular repliers on the last ${rp.posts} posts`}, and each post brings ~${fmtNum(rp.newPerPost)} new people${rp.fakeShare >= 0.2 ? `. ${pct(rp.fakeShare)} of repliers look fake` : ''}. ${s === 'good' ? 'A varied crowd: normal for a real audience.' : 'The same small group, or fake accounts, do most of the talking.'}`);
    } else na('who', 'Who replies', 20, 'A deep sniff reads the replies of its last posts.');

    // 6 · views pattern
    if (seen.length >= 8) {
      const v = seen.map((t) => t.views).sort((a, b) => a - b);
      const low = v[Math.floor(v.length * 0.2)], max = v[v.length - 1];
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const cv = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) / mean;
      const flat = cv < 0.08, spiky = max / mViews > 20, weak = low / mViews < 0.25;
      const s = flat || (spiky && eng != null && eng < 0.003) ? 'bad' : spiky || weak ? 'watch' : 'good';
      add('views', 'Views pattern', 10, grade(s, 10), s,
        `The weakest posts get ~${fmtNum(low)} views against a typical ~${fmtNum(mViews)}${spiky ? ` and the best ~${fmtNum(max)}` : ''}. ${flat ? 'Almost the same count on every post: views look bought.' : spiky ? 'A few posts got huge boosts: paid views or a viral hit.' : weak ? 'Uneven: some posts barely get seen.' : 'Consistent, the way an organic audience behaves.'}`);
    } else na('views', 'Views pattern', 10, 'Needs more of its posts with view counts.');

    // 7 · newest followers (deep sniff)
    let fakeF = null, ghostF = 0, newfStatus = null;
    if (deep?.n >= 20) {
      fakeF = clamp((deep.fake ?? 0) / deep.n + (deep.real == null ? (deep.sus ?? 0) / deep.n / 2 : 0));
      ghostF = deep.ghost != null ? clamp(deep.ghost / deep.n) : 0;
      const allowed = 0.12 + 0.04 * Math.log10(Math.max(1, f / 1000));
      const m = margin(fakeF, deep.n, deep.kind === 'random' ? deep.pool || f : Infinity);
      const pm = m != null && m >= 0.005 ? ` ± ${Math.max(1, Math.round(m * 100))}%` : '';
      // only call it bought when even the low end of the margin is above normal
      const low = fakeF - (m || 0);
      const s = fakeF <= allowed ? 'good' : low <= allowed * 1.5 ? 'watch' : 'bad';
      newfStatus = s;
      const who = deep.kind === 'random' ? `Of ${deep.n} followers picked at random` : `Of the ${deep.n} newest followers`;
      const extra = deep.proof?.farm ? ` ${deep.proof.farm.members} of them belong to a follower farm.` : '';
      add('newf', deep.kind === 'random' ? 'Followers' : 'Newest followers', 10, grade(s, 10), s,
        `${who}, ${pct(fakeF)}${pm} look fake or bought and ${pct(ghostF)} are inactive.${extra} ${s === 'good' ? `Normal for ${fmtNum(f)} followers: big accounts always attract fresh signups.` : `More than the ~${pct(allowed)} normal for this size: followers look bought.`}`);
    } else na('newf', 'Newest followers', 10, 'A deep sniff checks its followers.');

    // 8 · ad load
    const recent = own.filter((t) => !t.rt).slice(0, 40);
    if (recent.length >= 8) {
      let ads = 0, calls = 0, example = null;
      for (const t of recent) {
        const k = adKind(t);
        if (k === 'ad') ads++;
        if (k === 'call') calls++;
        if (k && (!example || (k === 'call' && example.kind !== 'Token call'))) example = { kind: k === 'call' ? 'Token call' : 'Ad', text: t.text };
      }
      const share = (ads + calls) / recent.length;
      const s = share < 0.1 ? 'good' : share < 0.3 ? 'watch' : 'bad';
      add('ads', 'Ad load', 10, grade(s, 10), s,
        `${ads} of the last ${recent.length} posts ${ads === 1 ? 'is an ad' : 'are ads'} (sponsor wording, tracking links, promo codes) and ${calls} ${calls === 1 ? 'is a token call' : 'are token calls'}. ${s === 'good' ? 'Mostly their own content, so a sponsored post stands out.' : s === 'watch' ? 'A fair amount of promotion: yours would compete with it.' : 'Mostly promotion: followers have learned to scroll past.'}`, { example });
    } else na('ads', 'Ad load', 10, 'Needs more of its posts.');

    // score
    const done = checks.filter((c) => c.status !== 'na');
    const maxPts = done.reduce((a, c) => a + c.max, 0);
    let score = maxPts ? Math.round((done.reduce((a, c) => a + c.pts, 0) / maxPts) * 100) : 50;
    const flags = [];
    if (p.defaultAvatar) flags.push('No profile photo');
    if (age != null && age < 30) flags.push(`Account created ${fmtAge(age)} ago`);
    if (/\d{6,}$/.test(p.handle || '')) flags.push('Auto-generated looking @handle');
    score -= (p.defaultAvatar ? 10 : 0) + (age != null && age < 30 ? 10 : 0) + (/\d{6,}$/.test(p.handle || '') ? 4 : 0);
    // caps: a single serious problem outweighs good checks, and the card says which one
    let capped = null;
    const capAt = (max, why) => { if (score > max) { score = max; capped = { at: max, why }; } };
    const bigReds = done.filter((c) => c.status === 'bad' && ['reach', 'rvl', 'who', 'newf'].includes(c.key)).length;
    if (bigReds >= 2 || done.filter((c) => c.status === 'bad').length >= 3) capAt(45, 'the audience checks don’t hold up');
    if (automated) capAt(labelled ? 30 : ppd != null && ppd > 300 ? 25 : ppd != null && ppd > 150 ? 40 : 45, labelled ? 'declared bot' : 'automated account');
    if (rel != null && rel < 0.3 && eng != null && eng < 0.003) capAt(38, 'nobody sees the posts, nobody reacts');
    if (fakeF != null && fakeF >= 0.5) capAt(35, 'most new followers look bought');
    if (pat && pat.dup > 0.25) capAt(30, 'it posts the same text again and again');
    score = clamp(score, 1, 99);
    let verdict = labelled ? { ...verdictOf(score), label: 'Declared bot' } : verdictOf(score);
    const book = f < 200 ? BOOK.small : automated || score < 50 ? BOOK.dont : score < 70 ? BOOK.negotiate : BOOK.book;

    // how much of the audience is real, and what a post is worth
    const autoPrice = labelled ? 0.4 : ppd > 150 ? 0.5 : ppd > 72 || sleepless ? 0.7 : 1; // automated posts get buried: a sponsored one is worth less
    const engF = eng != null ? clamp(eng / 0.008, 0.25, 1) : 1;
    const folF = fakeF != null ? 1 - fakeF : 1;
    const repF = rp && rp.replies >= 6 ? 1 - rp.fakeShare * 0.5 : 1;
    let realShare = null, realFollowers = null, realViews = null, price = null;
    if (rel != null || fakeF != null) {
      realShare = clamp((rel != null ? clamp(rel, 0.05, 1) : 1) * engF * folF * repF, 0.01, 1);
      realFollowers = Math.round(f * realShare);
    }
    if (mViews != null && seen.length >= 5) realViews = Math.max(0, Math.round(mViews * engF * repF));
    const niche = nicheOf(p, own);
    if (realFollowers != null && realViews != null) {
      const mid = (0.7 * Math.sqrt(realFollowers) + 0.12 * Math.pow(realViews, 0.9)) * niche.mult * autoPrice;
      price = { low: nicePrice(mid * 0.7), high: nicePrice(mid * 1.4), niche, auto: autoPrice };
    }

    // one short line: what's going on (the price, checks and numbers are shown elsewhere)
    const parts = [];
    const audBad = done.filter((c) => ['reach', 'eng', 'rvl', 'who', 'views', 'newf'].includes(c.key) && c.status === 'bad');
    if (automated && !labelled && !audBad.length) verdict = { ...verdict, label: 'Automated' }; // real audience, automated posting: say exactly that
    const names = (list) => list.map((c) => c.name.toLowerCase()).join(' and ');
    if (labelled) parts.push('X labels it as automated.');
    else if (automated && ppd != null && ppd > 72) parts.push(`~${fmtNum(ppd)} posts a day for ${fmtAge(age)}: no person keeps that up.`);
    else if (sleepless) parts.push('It posts around the clock, without a break.');
    if (automated) parts.push(audBad.length ? `On top of that, ${names(audBad.slice(0, 2))} don’t hold up.` : 'The audience itself looks real.');
    else if (verdict.key === 'real') parts.push('People see the posts and answer them.');
    else if (verdict.key === 'mostly') {
      const watch = done.filter((c) => c.status === 'watch');
      parts.push(watch.length ? `Worth a look: ${names(watch.slice(0, 2))}.` : 'A few things worth a look.');
    } else {
      const worst = done.filter((c) => c.status === 'bad').sort((x, y) => y.max - x.max);
      parts.push(worst.length ? `${cap(names(worst.slice(0, 2)))} give${worst.length > 1 ? '' : 's'} it away.` : 'The numbers look bigger than the audience behind them.');
    }

    const facts = { postsPerDay: ppd, age, sample: pat, views: mViews, engagement: eng };
    if (fakeF != null) {
      const realS = clamp(1 - fakeF - ghostF);
      const m = margin(fakeF, deep.n, deep.kind === 'random' ? deep.pool || f : Infinity);
      Object.assign(facts, { shares: { real: realS, ghost: ghostF, fake: fakeF, margin: m, kind: deep.kind || 'newest', n: deep.n }, realFollowersSample: Math.round(f * realS), ghostFollowers: Math.round(f * ghostF), fakeFollowers: Math.round(f * fakeF) });
    }
    return {
      score, verdict, book, automated, capped, summary: parts.join(' '),
      checks, flags, facts, realShare, realFollowers, realViews, price, niche,
      depth: deep?.n || rp ? 'deep' : done.length > 2 ? 'posts' : 'profile',
      proof: deep ? { ...(deep.proof || {}), ring: rp?.ring || null, recheck: deep.recheck || null, watchAt: deep.watch?.at || null, serious: newfStatus != null && newfStatus !== 'good' } : null,
    };
  }

  // ---------- Sniff the beagle: big floppy ears, a patch over one eye, a big nose that sniffs
  let uid = 0;
  function mascot(mood = 'idle', cls = '') {
    const id = `sf${(++uid).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    return `<svg class="sniff-dog mood-${mood} ${cls}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
<linearGradient id="${id}e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B07448"/><stop offset="1" stop-color="#7E4B2C"/></linearGradient>
<linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBEBD6"/><stop offset="1" stop-color="#F1D6B4"/></linearGradient>
<radialGradient id="${id}n" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#3A3350"/><stop offset="1" stop-color="#14111F"/></radialGradient>
<radialGradient id="${id}g" cx="50%" cy="55%" r="50%"><stop offset="0" stop-color="#7C5CFF" stop-opacity=".22"/><stop offset="1" stop-color="#7C5CFF" stop-opacity="0"/></radialGradient>
</defs>
<ellipse class="sd-glow" cx="60" cy="64" rx="54" ry="48" fill="url(#${id}g)"/>
<g class="sd-bob">
<path class="sd-ear sd-el" d="M33 34C15 36 7 58 11 80c2 11 13 14 18 5 6-11 9-29 13-42z" fill="url(#${id}e)"/>
<path class="sd-ear sd-er" d="M87 34c18 2 26 24 22 46-2 11-13 14-18 5-6-11-9-29-13-42z" fill="url(#${id}e)"/>
<path d="M60 22c21 0 34 15 34 37 0 24-15 41-34 41S26 83 26 59c0-22 13-37 34-37z" fill="url(#${id}f)"/>
<path d="M36 36c6-9 14-14 24-14s18 5 24 14c-6 7-14 10-24 10s-18-3-24-10z" fill="#C98B5B"/>
<path d="M60 24c-3 8-4 20-3 34h6c1-14 0-26-3-34z" fill="#FFF8EE"/>
<ellipse cx="73.5" cy="58" rx="10" ry="9" fill="#C98B5B"/>
<g class="sd-eyes"><g class="sd-gaze"><circle cx="46.5" cy="58.5" r="5" fill="#14111F"/><circle cx="73.5" cy="58.5" r="5" fill="#14111F"/><circle cx="48.4" cy="56.8" r="1.8" fill="#fff"/><circle cx="75.4" cy="56.8" r="1.8" fill="#fff"/></g></g>
<g class="sd-happy" fill="none" stroke="#14111F" stroke-width="3" stroke-linecap="round"><path d="M41 60q5.5-6.5 11 0"/><path d="M68 60q5.5-6.5 11 0"/></g>
<g class="sd-squint" fill="none" stroke="#14111F" stroke-linecap="round"><path d="M41 59h11" stroke-width="3"/><path d="M68 59h11" stroke-width="3"/><path d="M67 49l12-3" stroke-width="2.6"/></g>
<g class="sd-shock"><circle cx="46.5" cy="58.5" r="6.4" fill="#fff" stroke="#14111F" stroke-width="2.2"/><circle cx="73.5" cy="58.5" r="6.4" fill="#fff" stroke="#14111F" stroke-width="2.2"/><circle cx="46.5" cy="58.5" r="2.4" fill="#14111F"/><circle cx="73.5" cy="58.5" r="2.4" fill="#14111F"/></g>
<ellipse cx="38" cy="71" rx="5" ry="3" fill="#FF9BB0" opacity=".5"/><ellipse cx="82" cy="71" rx="5" ry="3" fill="#FF9BB0" opacity=".5"/>
<ellipse cx="60" cy="79" rx="19" ry="14" fill="#FFF8EE"/>
<path class="sd-tongue" d="M56 85q4 9 8 0z" fill="#FF7A93"/>
<path class="sd-mouth" d="M60 76v4M53 81q7 6 14 0" fill="none" stroke="#14111F" stroke-width="2.4" stroke-linecap="round"/>
<ellipse class="sd-o" cx="60" cy="84" rx="3.6" ry="4.4" fill="#14111F"/>
<g class="sd-nose"><path d="M60 64c6 0 10 2 10 6s-5 7-10 7-10-3-10-7 4-6 10-6z" fill="url(#${id}n)"/><ellipse cx="57" cy="66.5" rx="3" ry="1.5" fill="#fff" opacity=".7"/></g>
<g class="sd-air" fill="none" stroke="#7C5CFF" stroke-width="2.4" stroke-linecap="round"><path d="M45 66q-5-1-8 2"/><path d="M44 72q-6 0-9 3"/><path d="M75 66q5-1 8 2"/><path d="M76 72q6 0 9 3"/></g>
</g>
</svg>`;
  }
  function setMood(svg, mood) {
    if (!svg) return;
    const cls = svg.getAttribute('class').replace(/\bmood-\w+/, `mood-${mood}`);
    if (cls !== svg.getAttribute('class')) svg.setAttribute('class', cls);
  }
  const moodFor = (v) => ({ real: 'happy', mostly: 'happy', inflated: 'sus', mostlyfake: 'shock', fake: 'shock' })[v?.key] || 'idle';
  function gaze(svg, p) {
    if (!svg) return;
    let gx = 0, gy = 0;
    if (p) {
      const r = svg.getBoundingClientRect();
      const dx = p.x - (r.left + r.width / 2), dy = p.y - (r.top + r.height * 0.5);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 140);
      gx = (dx / d) * 2.4 * k;
      gy = (dy / d) * 2 * k;
    }
    svg.style.setProperty('--gx', `${gx.toFixed(2)}px`);
    svg.style.setProperty('--gy', `${gy.toFixed(2)}px`);
  }
  const MASCOT_CSS = `
.sniff-dog{overflow:visible}
.sniff-dog *{transform-box:fill-box;transform-origin:center}
.sniff-dog .sd-bob{animation:sd-bob 3.6s ease-in-out infinite}
.sniff-dog .sd-eyes{animation:sd-blink 5s infinite}
.sniff-dog .sd-gaze{transform:translate(var(--gx,0px),var(--gy,0px));transition:transform .3s cubic-bezier(.2,.8,.3,1)}
.sniff-dog .sd-el{transform-origin:80% 5%;animation:sd-ear 3.2s ease-in-out infinite}
.sniff-dog .sd-er{transform-origin:20% 5%;animation:sd-ear 3.2s ease-in-out infinite reverse}
.sniff-dog .sd-glow{animation:sd-glow 3.6s ease-in-out infinite}
.sniff-dog .sd-squint,.sniff-dog .sd-happy,.sniff-dog .sd-shock,.sniff-dog .sd-o,.sniff-dog .sd-tongue,.sniff-dog .sd-air{display:none}
.sniff-dog.mood-sniffing .sd-nose{animation:sd-sniff .26s ease-in-out infinite alternate}
.sniff-dog.mood-sniffing .sd-air{display:inline;animation:sd-air .8s ease-in-out infinite}
.sniff-dog.mood-sniffing .sd-bob{animation-duration:1.3s}
.sniff-dog.mood-happy .sd-eyes{display:none}
.sniff-dog.mood-happy .sd-happy,.sniff-dog.mood-happy .sd-tongue{display:inline}
.sniff-dog.mood-sus .sd-eyes{display:none}
.sniff-dog.mood-sus .sd-squint{display:inline}
.sniff-dog.mood-sus .sd-nose{animation:sd-sniff .5s ease-in-out infinite alternate}
.sniff-dog.mood-shock .sd-eyes,.sniff-dog.mood-shock .sd-mouth{display:none}
.sniff-dog.mood-shock .sd-shock,.sniff-dog.mood-shock .sd-o{display:inline}
.sniff-dog.mood-shock .sd-bob{animation:sd-shake .5s ease-in-out 2}
@keyframes sd-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}
@keyframes sd-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes sd-ear{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(4deg)}}
@keyframes sd-sniff{from{transform:scale(1)}to{transform:scale(1.1,.9)}}
@keyframes sd-air{0%{opacity:0;transform:translateX(0)}50%{opacity:1}100%{opacity:0;transform:translateX(2px)}}
@keyframes sd-glow{0%,100%{opacity:.6}50%{opacity:1}}
@keyframes sd-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-3px)}75%{transform:translateX(3px)}}
@media (prefers-reduced-motion:reduce){.sniff-dog *{animation:none!important}}`;

  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M8 14h.01M16 14h.01M2 13v2M22 13v2"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  };
  function icon(name, size = 16) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  root.Sniff = {
    VERSION, DAY, DEFAULTS, VERDICTS, esc, fmtNum, fmtInt, pct, fmtAge, clamp, median,
    verdictOf, BOOK, nicheOf, adKind, expectedReach, classifyFollowers, margin, patterns, analyze, mascot, setMood, moodFor, gaze, MASCOT_CSS, icon,
  };
})(typeof self !== 'undefined' ? self : globalThis);

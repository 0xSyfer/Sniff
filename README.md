# Sniff: truth score for X accounts

Sniff the beagle puts a score from 1 to 100 next to every profile picture on X.
Click it for the audit:
- how much of the audience is real;
- a fair price per post;
- book, negotiate or don't book;
- the 8 checks behind the score.

## Get it

- **Chrome Web Store** (coming soon): a free plan, and [Sniff Pro](https://syfer.fun/sniff/#pricing) for no daily limits. More on [syfer.fun/sniff](https://syfer.fun/sniff/).
- **From this repository**: load the folder unpacked, as below. An unpacked build has every Pro feature: it's there for developers and for your own use.

## Install (1 minute)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `Sniff` folder.
4. Pin the dog in the toolbar (puzzle icon → pin), then reload your X tab.

## The audit

| Score | Verdict | What to do |
|---|---|---|
| 80+ | **Real audience** | Book |
| 65–79 | **Mostly real** | Book (70+) or negotiate |
| 40–64 | **Inflated numbers** | Negotiate (50+) or don't book |
| 20–39 | **Mostly fake** | Don't book |
| 1–19 | **Fake** | Don't book |

**Overrides:**
- Automated accounts are capped at 25–45 and are always "Don't book".
- Two red flags on the audience checks, or three anywhere, also mean "Don't book".
- Accounts under 200 followers are "Too small".

### The 8 checks

1. **Posting rhythm**: posts a day since creation, hours of quiet a day, and X's "Automated" label.
2. **Real reach per post**: typical views compared with followers, against healthy accounts of that size (~9% at 1K, ~4.6% at 15K, ~2.8% at 100K).
3. **Engagement rate**: likes, replies and reposts per view (the X norm is about 1%).
4. **Replies vs likes**: real accounts get 6–50 replies per 100 likes. Fewer means bought likes; far more means reply rings.
5. **Who replies** (deep sniff): the replies under the last 5 posts. The same regulars every time, or fake-looking repliers, are red flags.
6. **Views pattern**: identical counts suggest bought views; huge spikes suggest paid boosts.
7. **Newest followers** (deep sniff): sorted into real, inactive and fake, compared with what is normal for the account's size.
8. **Ad load**: sponsor wording, tracking links, promo codes and token calls.

### Real followers and fair price

Sniff combines reach, engagement, newest followers, repliers and automation into the real share of the audience. The fair price per post grows with real followers and real views, times a niche factor:

| Niche | Factor |
|---|---|
| Crypto | ×0.56 |
| AI & tech | ×1.2 |
| Finance | ×1.3 |
| Gaming | ×0.9 |
| News | ×0.8 |

These are estimates from public signals, not proof.

### Fake followers

Signs of bought followers:
- they follow thousands of accounts and have almost no followers of their own;
- they were created recently, in batches (several made the same days);
- they arrived one after another;
- they use X's default @handle;
- they have no posts, likes or banner.

Lurkers (real people who never post) follow few accounts and their accounts are older. Sniff counts them as inactive, not fake.

## The proof

The card doesn't just give a number: it shows what you can check yourself, with clickable @handles.

- **Suspended by X since.**
  - Sniff remembers the accounts it flagged.
  - 3 weeks later it checks them again: "32 of the 80 accounts flagged on 1 Nov have since been suspended or deleted by X." That's X's own verdict.
- **Follower farms.**
  - For ~16 suspicious followers (and ~8 normal ones to compare), Sniff reads who they follow.
  - When the suspects all follow the same accounts and normal followers don't, it's a farm. The shared accounts are listed.
- **Batches.** Many empty accounts created the same days. The threshold grows with the sample, so chance signups don't count.
- **Delivered in a row.** A run of fake-looking followers, one after another.
- **Reply rings.** The accounts that reply to nearly every post.

On a healthy account, a few bots are normal (bots follow real accounts to look real). Sniff then shows them in grey as "normal background noise", not as a red flag.

## Random sample and margin of error

- When X shares the follower list, Sniff picks **300 followers at random** among the latest 15,000. The result comes with its margin of error, for example "Fake 12% ± 4%".
- Otherwise it falls back to the newest followers, and says so.
- A followers check only turns into a red flag when even the low end of the margin is above normal.

## Quick score vs Deep sniff

- **Quick score**: instant, from what X already loads. It runs checks 1, 2, 3, 4, 6 and 8.
- **Deep sniff**: one click on the card. It reads ~80 posts, the replies under the last 5, and ~200 newest followers, through X's own calls or an invisible frame.

Everything stays in your browser.

## Free plan and Pro

The Chrome Web Store version of Sniff has a free plan with daily limits, and Sniff Pro without them ([pricing](https://syfer.fun/sniff/#pricing), or every Syfer app with the [Syfer Suite](https://syfer.fun/apps/#suite)).
A build loaded unpacked from this repository has everything, with no Pro screens.

This repository holds no key, password or secret. Pro keys are signed by Syfer Pay (Stripe checkout) and checked in the extension with a public key, so nothing private is needed to build or run it. `syfer-pro.js` is copied from `syfer-pay/client/` by `npm run configure`: change it there, not here.

Privacy: [syfer.fun/apps/privacy](https://syfer.fun/apps/privacy/#sniff). Not affiliated with X Corp.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): free for personal and other noncommercial use, including running it from this repository. Selling it, or using it in a commercial product or service, needs a separate license from Syfer.

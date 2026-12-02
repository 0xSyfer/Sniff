# Sniff: Chrome Web Store listing

Paste each field into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The images are in this
folder (`npm run store` in syfer-pay renders them again; `npm run listings` rewrites this file).

## Package
- Upload: `syfer-pay/release/sniff-1.4.0.zip` (`npm run pack` in syfer-pay)

## Store listing
- **Name** (from the manifest): Sniff: truth score for X accounts
- **Summary** (106/132): A truth score on every X profile picture: real audience, fake followers, fair price per post, book or not.
- **Category**: Lifestyle › Social Networking
- **Language**: English
- **Icon**: icon-128.png
- **Screenshots** (1280×800): screenshot-1.png, screenshot-2.png, screenshot-3.png
- **Small promo tile** (440×280): promo-small.png
- **Marquee promo tile** (1400×560): promo-marquee.png
- **Official URL / Homepage**: https://syfer.fun/sniff/
- **Support URL**: https://github.com/0xSyfer/Sniff/issues

### Description
```
A score from 1 to 100 next to every profile picture on X. Click it for the audit: how much of the audience is real, a fair price per post, and whether to book them.

★ A score on every avatar: Scroll X as usual: each profile picture gets its truth score, from Legit green to Bot red.
★ The 8-check audit: Posting rhythm, real reach, engagement, replies vs likes, who replies, views pattern, newest followers, ad load.
★ A fair price per post: From real followers and real views, times a niche factor. Then a verdict: book, negotiate or don’t book.
★ Proof you can click: Follower farms, batches of empty accounts created the same days, fakes delivered in a row, reply rings: with the @handles.
★ Random sample, honest margin: 300 followers picked at random among the latest 15,000: “Fake 12% ± 4%”, not a guess.
★ X’s own verdict: Three weeks later, Sniff checks the accounts it flagged again. The ones X suspended confirm it.

FREE: A truth score on every profile picture · The quick audit: 6 checks · 3 deep sniffs a day.
PRO ($6/month or $39 once): Unlimited deep sniffs · Fair price per post and Book / Don't book · The proof: farms, batches, reply rings · Suspension recheck after 21 days.
Want every Syfer app? The Syfer Suite unlocks Aurora, Flock, Snip, Sniff and Pyre: $24/month or $199 once.

PRIVATE BY DESIGN
• Every figure traced to a check
• No login, nothing leaves your browser
• Estimates from public signals
• No account, no analytics, no ads, no trackers.

More: https://syfer.fun/sniff/
Privacy: https://syfer.fun/apps/privacy/#sniff

Not affiliated with X Corp.
```

## Privacy practices
- **Single purpose**: Sniff estimates how real an X account’s audience is and shows that score next to profile pictures on X.
- **storage**: Saves the settings, lists and results on the user’s computer, and the Pro license key if they buy one.
- **unlimitedStorage**: Large accounts produce large local lists and histories; they stay on the user’s computer instead of being trimmed.
- **declarativeNetRequest**: One rule, limited to x.com frames opened by the extension inside the user’s own X tab (marked with a query flag), lets that hidden x.com frame load. It changes nothing else.
- **https://x.com/***: The extension works on X: it reads the pages the user opens and acts in their own logged-in X tab.
- **https://twitter.com/***: Same as x.com, for users still on the twitter.com address.
- **externally_connectable (https://syfer.fun/*)**: lets the Syfer checkout page hand the Pro key to the extension after payment. Only that site can talk to it, and only to activate a key or ask the plan.
- **Remote code**: No, I am not using remote code.
- **Data usage**: tick *Website content* (the extension reads the X pages the user opens, and keeps the results on the user’s computer) and *Personally identifiable information* (only the email the user types to restore a lost Pro key, used once to find the purchase at Stripe, never stored).
- **Certify**: not sold to third parties · not used for purposes unrelated to the single purpose · not used for creditworthiness or lending.
- **Privacy policy URL**: https://syfer.fun/apps/privacy/#sniff

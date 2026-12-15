# bench - cloak site + relay

Static site plus a Cloudflare Worker relay. Two halves:

- `index.html` + `app.js` - the browser UI. Address bar, reader mode (zero setup), relay mode (full browsing), ghost tab (detached `about:blank`, no URL history), one-key panic to a Google Doc, title/favicon cloaking, hide-the-chrome hotkey.
- `worker.js` - the relay. Server-side fetch, strips CSP / X-Frame-Options / HSTS / COOP / COEP, rewrites `href|src|action|poster` through itself, forwards method and body.

## Live

GitHub Pages serves the static half:

    https://kristiyanpremium-jpg.github.io/bench/

## Deploy the relay

    npm i -g wrangler
    wrangler login
    wrangler deploy worker.js --name bench-relay

Then open the site, gear icon, Relay mode, paste the printed URL, Save.

## Modes

| Mode | Path | Needs |
|---|---|---|
| reader | `https://r.jina.ai/<url>` | nothing |
| relay | `<worker>/proxy?url=<url>` | deployed worker |
| direct | the URL itself | site must allow framing |

## Limits worth knowing

- Free tier: 100k req/day, ~10 ms CPU/request. Fine for pages, not video.
- Cookies are not relayed, so login-gated sites degrade. Ghost tab + per-session login.
- Bot checks (Turnstile, hCaptcha) usually fail through any relay.
- `*.workers.dev` hostnames are widely blocklisted. Custom domain fixes that.
- Sites that pin `Origin` or `Sec-Fetch-Site` may 403 the relay.

## Local preview

    npx serve .

## Device side

The relay handles network filtering only. ChromeOS device access (developer mode, unenrollment, MAC randomization, secure DNS) is a separate, physical job - no web page grants it.

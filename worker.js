// Bench relay - Cloudflare Worker.
//   npm i -g wrangler && wrangler login
//   wrangler deploy worker.js --name bench-relay
// Serves GET|POST /proxy?url=<absolute-url> and GET /health.

var MAX_BYTES = 8 * 1024 * 1024;

var CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,HEAD,PUT,DELETE,OPTIONS",
  "access-control-allow-headers": "*",
  "access-control-expose-headers": "*",
  "access-control-max-age": "86400"
};

var STRIP_RES = {
  "content-security-policy": 1,
  "content-security-policy-report-only": 1,
  "x-frame-options": 1,
  "content-encoding": 1,
  "content-length": 1,
  "transfer-encoding": 1,
  "strict-transport-security": 1,
  "cross-origin-opener-policy": 1,
  "cross-origin-embedder-policy": 1,
  "cross-origin-resource-policy": 1,
  "permissions-policy": 1,
  "report-to": 1,
  "nel": 1
};

var DROP_REQ = {
  "host": 1,
  "connection": 1,
  "content-length": 1,
  "accept-encoding": 1,
  "x-forwarded-proto": 1,
  "x-real-ip": 1,
  "cf-connecting-ip": 1,
  "cf-ray": 1,
  "cf-visitor": 1,
  "cf-ipcountry": 1
};

function json(obj, status) {
  var headers = Object.assign({ "content-type": "application/json" }, CORS);
  return new Response(JSON.stringify(obj), { status: status, headers: headers });
}

// Rewrite navigation and asset URLs so every hop stays inside the relay.
function rewriteHtml(html, target, origin) {
  var base = origin + "/proxy?url=";
  var prox = function (value) {
    return base + encodeURIComponent(new URL(value, target).toString());
  };
  var out = html.replace(/\b(href|src|action|poster)=(["'])([^"']+)\2/gi, function (m, attr, q, value) {
    if (/^(data:|blob:|javascript:|mailto:|tel:|about:|#)/i.test(value)) return m;
    if (value.indexOf(base) === 0) return m;
    try { return attr + "=" + q + prox(value) + q; } catch (err) { return m; }
  });
  // Integrity pins the original bytes; rewriting the URL invalidates the hash.
  out = out.replace(/\s+integrity=(["'])[^"']*\1/gi, "");
  out = out.replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, "");
  return out;
}

export default {
  async fetch(request) {
    var selfUrl = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (selfUrl.pathname === "/health") {
      return json({ ok: true, service: "bench-relay" }, 200);
    }
    if (selfUrl.pathname !== "/proxy") {
      return json({ ok: false, error: "use /proxy?url=<absolute-url>" }, 404);
    }

    var raw = selfUrl.searchParams.get("url");
    var target;
    try {
      target = new URL(raw || "");
    } catch (err) {
      return json({ ok: false, error: "bad or missing url" }, 400);
    }
    if (!/^https?:$/.test(target.protocol)) {
      return json({ ok: false, error: "scheme not allowed" }, 400);
    }
    if (target.host === selfUrl.host) {
      return json({ ok: false, error: "relay loop" }, 400);
    }

    var headers = new Headers();
    request.headers.forEach(function (value, key) {
      var k = key.toLowerCase();
      if (DROP_REQ[k] || k.indexOf("cf-") === 0) return;
      headers.set(key, value);
    });
    headers.set("accept-encoding", "identity");
    if (!headers.has("user-agent")) {
      headers.set("user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36");
    }

    var method = request.method;
    var hasBody = method !== "GET" && method !== "HEAD";
    var upstream;
    try {
      upstream = await fetch(target.toString(), {
        method: method,
        headers: headers,
        body: hasBody ? request.body : undefined,
        redirect: "follow",
        cf: { cacheTtl: 0 }
      });
    } catch (err) {
      return json({ ok: false, error: "upstream fetch failed: " + err.message }, 502);
    }

    var outHeaders = new Headers(CORS);
    upstream.headers.forEach(function (value, key) {
      if (STRIP_RES[key.toLowerCase()]) return;
      outHeaders.set(key, value);
    });

    var type = (upstream.headers.get("content-type") || "").toLowerCase();

    if (type.indexOf("text/html") === -1) {
      var buf = await upstream.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) {
        return json({ ok: false, error: "response too large" }, 413);
      }
      return new Response(buf, { status: upstream.status, headers: outHeaders });
    }

    var text = await upstream.text();
    if (text.length > MAX_BYTES) {
      return json({ ok: false, error: "response too large" }, 413);
    }

    outHeaders.set("content-type", "text/html; charset=utf-8");
    var html = rewriteHtml(text, target.toString(), selfUrl.origin);
    return new Response(html, { status: upstream.status, headers: outHeaders });
  }
};

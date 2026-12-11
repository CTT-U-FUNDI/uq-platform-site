const { onRequest } = require("firebase-functions/v2/https");

const BASE = "https://api.uqplatform.com";

exports.uqApiRelay = onRequest({ region: "europe-west1", timeoutSeconds: 120 }, async (req, res) => {
  const path = (req.url || "/").replace(/^\/__uq_api/, "") || "/";
  const target = BASE + path + (req.url.includes("?") ? "?" + req.url.split("?")[1] : "");
  const headers = {};
  for (const [k, v] of Object.entries(req.headers || {})) {
    const lk = k.toLowerCase();
    if (lk === "host" || lk === "content-length" || lk === "origin" || lk === "referer") continue;
    headers[k] = v;
  }
  headers["Origin"] = "https://app.uqplatform.com";
  let body = undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    if (!headers["content-type"] && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  }
  try {
    const upstream = await fetch(target, { method: req.method, headers, body, redirect: "manual" });
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.status(upstream.status);
    upstream.headers.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (lk === "transfer-encoding" || lk === "content-length" || lk === "connection") return;
      res.setHeader(k, v);
    });
    res.send(buf);
  } catch (e) {
    res.status(502).json({ error: "relay_failed", message: String(e && e.message || e) });
  }
});

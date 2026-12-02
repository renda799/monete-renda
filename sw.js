const SCOPE = self.registration.scope;
const CACHE_PREFIX = "monete-renda:" + SCOPE + ":";
const CACHE = CACHE_PREFIX + "v6";
const HOME = new URL("./", SCOPE).href;
const APP = new Set([
  "./", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png",
  "./recognition.js", "./coin-visual.js", "./euro-references.json", "./ocr/tesseract.min.js",
  "./ocr/worker.min.js", "./ocr/tesseract-core-lstm.wasm.js", "./ocr/eng.traineddata.gz",
].map((path) => new URL(path, SCOPE).href));

self.addEventListener("install", (event) => {
  const requests = [...APP].map((url) => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const previous = keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE);
    // The legacy cache used root URLs. Only the root installation owns it.
    if (new URL(SCOPE).pathname === "/" && keys.includes("mr-v5")) previous.push("mr-v5");
    await Promise.all(previous.map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(SCOPE)) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await (await caches.open(CACHE)).match(HOME)) || Response.error()));
  } else if (APP.has(request.url)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(request) || fetch(request)));
  }
});

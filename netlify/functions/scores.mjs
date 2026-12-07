import { getStore } from "@netlify/blobs";

const GAMES = { playdead: 20000, dash: 1500, dumpster: 4000, hodl: 1800, whack: 400 }; // max believable score
const KEEP = 50, SHOW = 10;
const BAD = /(fuck|shit|nigg|fag|cunt|retard|kike|rape|porn|t\.me|http|www\.|\.com|0x[0-9a-f]{6})/i;
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req, context) => {
  const store = getStore({ name: "arcade-scores", consistency: "strong" });
  const url = new URL(req.url);
  if (req.method === "GET") {
    const game = url.searchParams.get("game");
    if (game) { if (!(game in GAMES)) return json({ error: "bad game" }, 400); return json({ game, top: ((await store.get(game, { type: "json" })) || []).slice(0, SHOW) }); }
    const all = {}; for (const g of Object.keys(GAMES)) all[g] = ((await store.get(g, { type: "json" })) || []).slice(0, SHOW);
    return json(all);
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const game = String(b.game || ""), score = Number(b.score);
  let name = String(b.name || "").replace(/[^\w .\-🦝]/gu, "").trim().slice(0, 14);
  if (!(game in GAMES)) return json({ error: "bad game" }, 400);
  if (!Number.isFinite(score) || score <= 0 || score > GAMES[game]) return json({ error: "score rejected" }, 400);
  if (name.length < 2 || BAD.test(name)) return json({ error: "pick another name" }, 400);
  // rate limit: 1 submit / 20s per IP
  const ip = context.ip || req.headers.get("x-nf-client-connection-ip") || "x";
  const rk = "rl-" + ip.replace(/[^\w.:]/g, "");
  const last = Number(await store.get(rk)) || 0, now = Date.now();
  if (now - last < 20000) return json({ error: "slow down, possum" }, 429);
  await store.set(rk, String(now));
  const list = (await store.get(game, { type: "json" })) || [];
  const prev = list.findIndex(e => e.name.toLowerCase() === name.toLowerCase());
  if (prev >= 0) { if (list[prev].score >= score) return json({ ok: true, rank: prev + 1, top: list.slice(0, SHOW), note: "kept your higher score" }); list.splice(prev, 1); }
  list.push({ name, score: Math.round(score * 10) / 10, t: now });
  list.sort((a, b) => b.score - a.score || a.t - b.t);
  const trimmed = list.slice(0, KEEP);
  await store.setJSON(game, trimmed);
  const rank = trimmed.findIndex(e => e.name === name && e.t === now) + 1;
  return json({ ok: true, rank: rank || null, top: trimmed.slice(0, SHOW) });
};

export const config = { path: "/api/scores" };

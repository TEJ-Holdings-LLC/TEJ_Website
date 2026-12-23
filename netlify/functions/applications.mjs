// TEJ Holdings · East Chicago tenant applications
// Receives applications from the two form pages and saves them as files in GitHub.
// Also serves the password-protected Inbox (list + delete).
//
// Environment variables (set in Netlify → Site configuration → Environment variables):
//   GITHUB_TOKEN    required  fine-grained token, repo TEJ_Website only, Contents: Read and write
//   INBOX_PASSWORD  required  password for the Inbox page
//   GITHUB_REPO     optional  default "tbabel-blip/TEJ_Website"
//   GITHUB_BRANCH   optional  default "main"
//
// Files written (one commit per change, tagged [skip netlify] so the site is not redeployed):
//   _data/applications/truck/<REF>.json   one file per application
//   _data/applications/truck-index.json   all applications (what the Inbox reads)
//   _data/applications/truck.csv          all applications, opens in Excel
//   (same for yard)

export const config = { path: "/api/applications" };

const APPS = { truck: { prefix: "EC", label: "Trucking Terminal" }, yard: { prefix: "CY", label: "Yard Space" } };
const MAX_BODY = 300_000;

const env = (k, d) => {
  try { const v = globalThis.Netlify?.env?.get?.(k); if (v) return v; } catch (e) {}
  return process.env[k] || d;
};
const API = () => env("GITHUB_API", "https://api.github.com");
const REPO = () => env("GITHUB_REPO", "tbabel-blip/TEJ_Website");
const BRANCH = () => env("GITHUB_BRANCH", "main");

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

class GhError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function gh(method, path, body, accept = "application/vnd.github+json") {
  const r = await fetch(`${API()}/repos/${REPO()}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env("GITHUB_TOKEN")}`,
      accept,
      "x-github-api-version": "2022-11-28",
      "user-agent": "tej-applications",
      ...(body ? { "content-type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new GhError(r.status, `GitHub ${method} ${path} → ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return accept.includes("raw") ? r.text() : r.json();
}

const dir = app => `_data/applications`;
const indexPath = app => `${dir(app)}/${app}-index.json`;
const csvPath = app => `${dir(app)}/${app}.csv`;
const filePath = (app, ref) => `${dir(app)}/${app}/${ref}.json`;

async function readIndex(app, at) {
  const t = await gh("GET", `/contents/${indexPath(app)}?ref=${encodeURIComponent(at)}`, null, "application/vnd.github.raw+json");
  if (t == null) return [];
  try { const a = JSON.parse(t); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

// Chicago date for the reference number, so it always matches the CST time shown in the Inbox.
function cstDate(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "2-digit", month: "2-digit", day: "2-digit" })
    .formatToParts(d).map(x => [x.type, x.value]));
  return p.year + p.month + p.day;
}
const CH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I, easier to read over the phone
const rand4 = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => CH[b % CH.length]).join("");
const cstText = ms => new Date(ms).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

function buildCsv(index) {
  const cols = ["Reference", "Submitted (CST)", "Legal Name"];
  const rows = index.map(rec => {
    const r = { "Reference": rec.ref, "Submitted (CST)": cstText(rec.submittedAtMs), "Legal Name": rec.legalName || "" };
    for (const [c, v] of (Array.isArray(rec.csv) ? rec.csv : [])) {
      if (typeof c !== "string") continue;
      if (!cols.includes(c)) cols.push(c);
      r[c] = v;
    }
    return r;
  });
  const q = v => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // stop Excel from treating answers as formulas
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\ufeff" + [cols.map(q).join(","), ...rows.map(r => cols.map(c => q(r[c])).join(","))].join("\r\n") + "\r\n";
}

// Apply a change as ONE commit on top of the latest branch head. Retries if someone else committed first.
async function commit(app, mutate, message) {
  for (let attempt = 0; attempt < 7; attempt++) {
    const head = await gh("GET", `/git/ref/heads/${BRANCH()}`);
    if (!head) throw new GhError(500, `Branch ${BRANCH()} not found`);
    const headSha = head.object.sha;
    const headCommit = await gh("GET", `/git/commits/${headSha}`);
    const index = await readIndex(app, headSha);
    const res = mutate(index);                 // { index, files: [{path, content|null}] , result }
    const tree = await gh("POST", `/git/trees`, {
      base_tree: headCommit.tree.sha,
      tree: [
        ...res.files.map(f => f.content == null
          ? { path: f.path, mode: "100644", type: "blob", sha: null }
          : { path: f.path, mode: "100644", type: "blob", content: f.content }),
        { path: indexPath(app), mode: "100644", type: "blob", content: JSON.stringify(res.index, null, 1) + "\n" },
        { path: csvPath(app), mode: "100644", type: "blob", content: buildCsv(res.index) }
      ]
    });
    const c = await gh("POST", `/git/commits`, { message: message(res) + " [skip netlify]", tree: tree.sha, parents: [headSha] });
    try {
      await gh("PATCH", `/git/refs/heads/${BRANCH()}`, { sha: c.sha, force: false });
      return res.result;
    } catch (e) {
      if (e.status === 422 || e.status === 409) { await new Promise(r => setTimeout(r, 150 + Math.random() * 400 * (attempt + 1))); continue; }
      throw e;
    }
  }
  throw new GhError(503, "Busy, please retry");
}

function authed(req) {
  const want = env("INBOX_PASSWORD", "");
  const got = req.headers.get("x-inbox-password") || "";
  if (!want || got.length !== want.length) return false;
  let d = 0; for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return d === 0;
}

function sameSite(req) {
  const o = req.headers.get("origin");
  if (!o) return true;
  try {
    const u = new URL(o), self = new URL(req.url);
    // Only the pages on this site may submit: the request's own address (tejdevelopment.com or this site's Netlify address)
    // and tejdevelopment.com / www.tejdevelopment.com.
    return u.origin === self.origin || u.hostname === "tejdevelopment.com" || u.hostname === "www.tejdevelopment.com";
  } catch (e) { return false; }
}

const str = (v, n = 300) => (typeof v === "string" ? v : "").slice(0, n).trim();

export default async (req) => {
  try {
    if (!env("GITHUB_TOKEN")) return json(500, { error: "not-configured", message: "GITHUB_TOKEN is not set in Netlify." });
    const url = new URL(req.url);

    // ---------- applicant submits ----------
    if (req.method === "POST") {
      if (!sameSite(req)) return json(403, { error: "origin" });
      const raw = await req.text();
      if (raw.length > MAX_BODY) return json(413, { error: "too-large" });
      let b; try { b = JSON.parse(raw); } catch (e) { return json(400, { error: "bad-json" }); }
      const app = b.app;
      if (!APPS[app]) return json(400, { error: "bad-app" });
      if (b.hp) return json(200, { ok: true, ref: APPS[app].prefix + "-" + cstDate(new Date()) + "-" + rand4() }); // bot: pretend success, save nothing
      if (!b.answers || typeof b.answers !== "object" || Array.isArray(b.answers)) return json(400, { error: "bad-answers" });
      if (!str(b.answers.legalName)) return json(400, { error: "missing-legal-name" });
      const now = new Date();
      const result = await commit(app, index => {
        const taken = new Set(index.map(r => r.ref));
        let ref; do { ref = `${APPS[app].prefix}-${cstDate(now)}-${rand4()}`; } while (taken.has(ref));
        const rec = {
          ref, app,
          legalName: str(b.answers.legalName),
          usdot: str(b.answers.usdot, 40),
          contact: str(b.answers.contactName),
          email: str(b.answers.email),
          submittedAt: now.toISOString(),
          submittedAtMs: +now,
          answers: b.answers,
          csv: Array.isArray(b.csv) ? b.csv.filter(p => Array.isArray(p) && p.length === 2).map(([c, v]) => [String(c).slice(0, 200), String(v ?? "").slice(0, 5000)]) : []
        };
        return { index: [...index, rec], files: [{ path: filePath(app, ref), content: JSON.stringify(rec, null, 1) + "\n" }], result: { ok: true, ref } };
      }, res => `New ${APPS[app].label} application ${res.result.ref}`);
      return json(200, result);
    }

    // ---------- Inbox (password required) ----------
    if (!authed(req)) return json(401, { error: "auth" });

    if (req.method === "GET") {
      if (url.searchParams.has("counts")) {
        const [t, y] = await Promise.all([readIndex("truck", BRANCH()), readIndex("yard", BRANCH())]);
        return json(200, { truck: t.length, yard: y.length });
      }
      const app = url.searchParams.get("app");
      if (!APPS[app]) return json(400, { error: "bad-app" });
      return json(200, { apps: await readIndex(app, BRANCH()) });
    }

    if (req.method === "DELETE") {
      let b; try { b = await req.json(); } catch (e) { return json(400, { error: "bad-json" }); }
      const app = b.app, ref = str(b.ref, 40);
      if (!APPS[app] || !/^[A-Z]{2}-\d{6}-[A-Z0-9]{4}$/.test(ref)) return json(400, { error: "bad-ref" });
      const result = await commit(app, index => {
        const had = index.some(r => r.ref === ref);
        return { index: index.filter(r => r.ref !== ref), files: had ? [{ path: filePath(app, ref), content: null }] : [], result: { ok: true, deleted: had } };
      }, () => `Delete ${APPS[app].label} application ${ref}`);
      return json(200, result);
    }

    return json(405, { error: "method" });
  } catch (e) {
    console.error(e);
    return json(e.status === 503 ? 503 : 502, { error: "github", message: String(e.message || e).slice(0, 300) });
  }
};

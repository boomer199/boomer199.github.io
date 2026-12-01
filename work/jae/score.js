// A line-for-line port of JAE's deterministic scoring pass (src/jae/scoring/).
// Each dimension returns 0-100, or null when it has no signal for this job.

// Python's round() rounds halves to even; Math.round doesn't.
export function pyRound(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text, needle) => new RegExp("\\b" + esc(needle) + "\\b").test(text);

function termHits(text, terms) {
  const t = text.toLowerCase();
  let hits = 0;
  for (const term of terms) {
    const n = term.trim().toLowerCase();
    if (n && has(t, n)) hits++;
  }
  return hits;
}

const INTERN = /\b(?:interns?|internships?|co-?op|co op|students?|undergrad(?:uate)?s?|summer associates?|new grad(?:uate)?s?)\b/i;
const SENIOR_TERMS = ["senior", "staff", "principal", "lead", "manager", "director", "vp ", "vice president", "head of", "marketing", "sales", "recruiter", "hr ", "legal", "finance", "accounting", "counsel", "executive"];
const QUICK = ["greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com", "easy apply", "one-click apply", "quick apply"];
const FRICTION = ["cover letter required", "multiple rounds", "writing sample", "portfolio required", "mail your resume", "apply by email", "printed application"];

function matchFraction(term, text) {
  const words = term.toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!words.length) return 0;
  const t = text.toLowerCase();
  return words.filter((w) => has(t, w)).length / words.length;
}

export const DIMENSIONS = {
  role_match(job, c) {
    const terms = c.include_titles;
    if (!terms.length) return null;
    const bt = Math.max(...terms.map((t) => matchFraction(t, job.title)));
    const bd = Math.max(...terms.map((t) => matchFraction(t, job.description)));
    return pyRound(Math.max(bt * 100, bd * 100 * 0.6));
  },
  seniority_fit(job, c) {
    const desired = new Set(c.desired_levels);
    if (!desired.size) return null;
    const title = job.title.trim();
    const lower = title.toLowerCase();
    const level = INTERN.test(title) ? "intern" : SENIOR_TERMS.some((s) => lower.includes(s)) ? "senior" : "mid";
    if (desired.has(level)) return 100;
    return level === "mid" ? 30 : 0;
  },
  skills_match(job, c) {
    const include = [...new Set(c.skills.map((s) => s.toLowerCase()))];
    if (!include.length) return null;
    const text = `${job.title} ${job.description}`;
    const base = pyRound((100 * termHits(text, include)) / include.length);
    return clamp(base - 20 * termHits(text, c.exclude), 0, 100);
  },
  location(job, c) {
    if (!c.preferred_locations.length && !c.acceptable_locations.length) return null;
    const loc = job.location.trim();
    if (c.remote_ok && loc.toLowerCase().includes("remote")) return 100;
    if (termHits(loc, c.preferred_locations) > 0) return 100;
    if (termHits(loc, c.acceptable_locations) > 0) return 75;
    return 20;
  },
  comp(job, c) {
    if (c.comp_floor == null || !job.compensation) return null;
    const amounts = [...job.compensation.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|K)?/g)].map(
      (m) => parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1)
    );
    if (!amounts.length) return null;
    const amount = Math.max(...amounts);
    if (amount >= c.comp_floor) return 100;
    if (c.comp_floor <= 0) return 0;
    return clamp(pyRound((100 * amount) / c.comp_floor), 0, 99);
  },
  company_fit(job, c) {
    if (!c.preferred_companies.length && !c.avoid.length) return null;
    const text = `${job.company} ${job.description}`;
    return clamp(50 + 25 * termHits(text, c.preferred_companies) - 35 * termHits(text, c.avoid), 0, 100);
  },
  recency(job) {
    if (job.days_ago == null) return null;
    if (job.days_ago <= 3) return 100;
    if (job.days_ago >= 30) return 0;
    return pyRound((100 * (30 - job.days_ago)) / 27);
  },
  source_quality(job) {
    const len = job.description.trim().length;
    if (len >= 400) return 100;
    if (len <= 100) return 20;
    return pyRound(20 + (80 * (len - 100)) / 300);
  },
  application_friction(job) {
    const url = job.apply_url.toLowerCase();
    const d = job.description.toLowerCase();
    const quick = QUICK.some((p) => url.includes(p) || d.includes(p));
    const friction = FRICTION.some((p) => d.includes(p));
    if (quick && friction) return 55;
    if (quick) return 90;
    if (friction) return 25;
    return null;
  },
};

// The aggregator in scoring/deterministic.py.
export function scoreJob(job, config, weights, required) {
  const breakdown = {};
  let sum = 0;
  let total = 0;
  const checks = [];
  for (const key of Object.keys(DIMENSIONS)) {
    const raw = DIMENSIONS[key](job, config);
    const isRequired = required.has(key);
    breakdown[key] = { raw, weight: weights[key], required: isRequired };
    if (isRequired) checks.push(raw);
    else if (raw !== null && weights[key] > 0) {
      sum += weights[key] * raw;
      total += weights[key];
    }
  }
  const base = total > 0 ? pyRound(sum / total) : 50;
  if (!checks.length) return { score: base, breakdown, gate: null };
  const pass = checks.every((r) => r !== null && r >= 50);
  return { score: pass ? 60 + pyRound((base * 40) / 100) : pyRound((base * 59) / 100), breakdown, gate: pass };
}

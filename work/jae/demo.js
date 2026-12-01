// JAE case study: re-rank made-up listings with the real deterministic scoring rules.
import { scoreJob } from "./score.js";

const CONFIG = {
  include_titles: ["software engineer intern", "software engineering intern", "machine learning intern"],
  desired_levels: ["intern"],
  skills: ["python", "typescript", "react", "sql", "pytorch"],
  exclude: ["security clearance"],
  preferred_locations: ["madison", "chicago"],
  acceptable_locations: ["new york", "san francisco"],
  remote_ok: true,
  comp_floor: 35,
  preferred_companies: ["developer tools", "climate"],
  avoid: ["gambling"],
};

// Made-up companies and postings, written to exercise each rule.
const JOBS = [
  {
    title: "Software Engineer Intern, Summer 2027", company: "Northwind Robotics", location: "Madison, WI",
    compensation: "$38 - $45 an hour", days_ago: 2, apply_url: "https://boards.greenhouse.io/northwind/jobs/1",
    description: "Join the platform team for twelve weeks and ship real features. You will write Python services that talk to our warehouse robots, build internal dashboards in React and TypeScript, and help us move our telemetry into SQL so the ops team can answer their own questions. You'll pair with a mentor every day, present a project at the end of the summer, and leave with code running in production. We hire interns as full-time engineers whenever we can.",
  },
  {
    title: "Machine Learning Intern", company: "Lumen Health", location: "Remote (US)",
    compensation: "$48/hr", days_ago: 6, apply_url: "https://jobs.ashbyhq.com/lumen/2",
    description: "Lumen builds models that flag early signs of sepsis from hospital vitals. As an ML intern you will train and evaluate PyTorch models on de-identified time series, write the Python pipelines that feed them, and work with clinicians to decide which mistakes matter most. Experience with SQL is a plus. You must be enrolled in a degree program through at least December 2027.",
  },
  {
    title: "Senior Backend Engineer", company: "Fieldstone Data", location: "Chicago, IL",
    compensation: "$170k - $210k", days_ago: 1, apply_url: "https://jobs.lever.co/fieldstone/3",
    description: "We're looking for a senior engineer with six or more years of experience to lead the design of our ingestion service. You'll own Python services end to end, tune SQL on large Postgres clusters, and mentor a team of four. Our stack also includes TypeScript on the front end. This role reports to the director of engineering.",
  },
  {
    title: "Software Engineering Intern", company: "Bluebird Games", location: "New York, NY",
    compensation: "$40/hr", days_ago: 12, apply_url: "https://careers.bluebird.example/apply",
    description: "Bluebird makes social casino and sports gambling apps played by millions. Interns build features in TypeScript and React for our web lobby, write SQL to analyse player behaviour, and run A/B tests. Cover letter required. Applicants should be comfortable with multiple rounds of interviews.",
  },
  {
    title: "Data Analyst Co-op", company: "Prairie Grid", location: "Minneapolis, MN",
    compensation: "", days_ago: 26, apply_url: "https://prairiegrid.example/careers",
    description: "Prairie Grid is a climate company that helps rural co-ops plan battery storage. Our co-op students write scripts to clean meter data, build forecasts, and turn them into maps the planning team can use. Six-month placement starting in January.",
  },
  {
    title: "Frontend Intern", company: "Harbor Labs", location: "San Francisco, CA",
    compensation: "$52/hr", days_ago: 3, apply_url: "https://jobs.ashbyhq.com/harbor/6",
    description: "Developer tools startup. Build our editor UI in TypeScript and React. Summer 2027.",
  },
  {
    title: "Product Marketing Intern", company: "Northwind Robotics", location: "Detroit, MI",
    compensation: "$22/hr", days_ago: 18, apply_url: "https://boards.greenhouse.io/northwind/jobs/7",
    description: "Help tell the story of our warehouse robots. You'll interview customers, write launch posts and case studies, and work with the sales team on demos. Some familiarity with spreadsheets helps you measure what's working. Writing sample requested with your application.",
  },
  {
    title: "Software Engineer, New Grad", company: "Copper Ridge Systems", location: "Remote",
    compensation: "$125,000", days_ago: 40, apply_url: "https://copperridge.example/jobs/8",
    description: "Our new grad program places you on a product team for two years with a dedicated mentor. You'll write TypeScript and Python across our billing platform, take part in on-call once you're ready, and get a learning budget every year. Applicants who need a security clearance are not eligible for this role. We review applications on a rolling basis and usually reply within two weeks.",
  },
];

const DIMS = [
  ["role_match", "Job title", 20],
  ["seniority_fit", "Level", 12],
  ["skills_match", "Skills", 15],
  ["location", "Location", 12],
  ["comp", "Pay", 8],
  ["company_fit", "Company", 8],
  ["recency", "How recent", 10],
  ["source_quality", "Full description", 8],
  ["application_friction", "Easy to apply", 7],
];
const AI_THRESHOLD = 70;

const weights = Object.fromEntries(DIMS.map(([k, , w]) => [k, w]));
const required = new Set(["seniority_fit"]);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const sliders = document.getElementById("weights");
const list = document.getElementById("ranked");
const costEl = document.getElementById("ai-cost");
const mustIntern = document.getElementById("must-intern");
const open = new Set();

// Sliders
for (const [key, label] of DIMS) {
  const row = document.createElement("div");
  row.className = "w-row";
  row.innerHTML = `<label for="w-${key}">${label}</label><input type="range" id="w-${key}" min="0" max="100" step="1" value="${weights[key]}"><output for="w-${key}">${weights[key]}</output>`;
  const input = row.querySelector("input");
  const out = row.querySelector("output");
  input.addEventListener("input", () => {
    weights[key] = Number(input.value);
    out.textContent = input.value;
    render();
  });
  sliders.appendChild(row);
}
mustIntern.addEventListener("change", () => {
  mustIntern.checked ? required.add("seniority_fit") : required.delete("seniority_fit");
  render();
});
document.getElementById("reset-weights").addEventListener("click", () => {
  for (const [key, , w] of DIMS) {
    weights[key] = w;
    const input = document.getElementById(`w-${key}`);
    input.value = w;
    input.nextElementSibling.textContent = w;
  }
  mustIntern.checked = true;
  required.add("seniority_fit");
  render();
});

const rows = JOBS.map((job, i) => {
  const li = document.createElement("li");
  li.className = "job";
  li.innerHTML = `
    <button type="button" class="job-head" aria-expanded="false" aria-controls="why-${i}">
      <span class="job-score"></span>
      <span class="job-main"><span class="job-title">${job.title}</span><span class="job-where">${job.company}, ${job.location}</span></span>
      <span class="job-flag"></span>
    </button>
    <div class="job-bar"><i></i></div>
    <div class="job-why" id="why-${i}" hidden></div>`;
  li.querySelector(".job-head").addEventListener("click", () => {
    open.has(i) ? open.delete(i) : open.add(i);
    render();
  });
  list.appendChild(li);
  return { li, job, i };
});

function why(res) {
  const cells = DIMS.map(([k, label]) => {
    const b = res.breakdown[k];
    const value = b.raw === null ? "no signal" : b.raw;
    const note = b.required ? "must pass" : b.raw === null ? "left out" : `weight ${b.weight}`;
    return `<tr><th scope="row">${label}</th><td class="num">${value}</td><td>${note}</td></tr>`;
  }).join("");
  const gate = res.gate === null ? "" : `<p>${res.gate ? "Passes" : "Fails"} the internship check, so the score is placed in the ${res.gate ? "60 to 100" : "0 to 59"} band.</p>`;
  return `<table><thead><tr><th>Rule</th><th class="num">Score</th><th></th></tr></thead><tbody>${cells}</tbody></table>${gate}`;
}

function render() {
  const scored = rows.map((r) => ({ ...r, res: scoreJob(r.job, CONFIG, weights, required) }));
  scored.sort((a, b) => b.res.score - a.res.score || a.i - b.i);

  // FLIP: remember where each row was, reorder, then animate from there.
  const before = new Map(scored.map((r) => [r.li, r.li.getBoundingClientRect().top]));
  let lineDrawn = false;
  list.querySelector(".ai-line")?.remove();
  for (const r of scored) {
    if (!lineDrawn && r.res.score < AI_THRESHOLD) {
      const line = document.createElement("li");
      line.className = "ai-line";
      line.setAttribute("aria-hidden", "true");
      line.textContent = `Below ${AI_THRESHOLD} is never sent to AI review`;
      list.appendChild(line);
      lineDrawn = true;
    }
    list.appendChild(r.li);
    r.li.querySelector(".job-score").textContent = r.res.score;
    r.li.querySelector(".job-bar i").style.width = `${r.res.score}%`;
    const above = r.res.score >= AI_THRESHOLD;
    r.li.classList.toggle("above", above);
    r.li.querySelector(".job-flag").textContent = above ? "AI review" : "";
    const isOpen = open.has(r.i);
    r.li.querySelector(".job-head").setAttribute("aria-expanded", String(isOpen));
    const w = r.li.querySelector(".job-why");
    w.hidden = !isOpen;
    if (isOpen) w.innerHTML = why(r.res);
  }
  if (!reduceMotion) {
    for (const r of scored) {
      const dy = before.get(r.li) - r.li.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      r.li.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.7,.2,1)" });
    }
  }

  // JAE's own estimate: characters / 4 tokens in, 400 tokens out, Claude Haiku at $1 / $5 per million.
  const PROFILE_CHARS = 2400;
  const sent = scored.filter((r) => r.res.score >= AI_THRESHOLD);
  const tokensIn = sent.reduce((t, r) => t + (r.job.description.length + r.job.title.length + PROFILE_CHARS) / 4, 0);
  const cost = (tokensIn * 1 + sent.length * 400 * 5) / 1e6;
  costEl.textContent = sent.length
    ? `${sent.length} of ${JOBS.length} listings clear ${AI_THRESHOLD}. Reviewing them with Claude Haiku would cost about $${cost.toFixed(4)}, and JAE asks before spending it.`
    : `No listing clears ${AI_THRESHOLD}, so nothing would be sent to AI review.`;
}

render();

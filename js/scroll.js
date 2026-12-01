// Scroll details below the hero. Project pictures open up as they come into view, and the
// experience timeline fills in as you read down it. Nothing moves with reduced motion.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.documentElement.classList.add("motion");

  // Project pictures: open once, the first time each one is mostly on screen.
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("in");
        io.unobserve(e.target);
      }
    },
    { threshold: 0.25 }
  );
  document.querySelectorAll(".project-media").forEach((m) => io.observe(m));

  // Timeline: a rail that fills to the middle of the screen, and a dot per job that lights up once passed.
  const timeline = document.querySelector(".timeline");
  if (!timeline) return;
  const rail = document.createElement("div");
  rail.className = "rail";
  rail.setAttribute("aria-hidden", "true");
  rail.innerHTML = "<i></i>";
  timeline.appendChild(rail);
  const fill = rail.firstChild;
  const items = [...timeline.querySelectorAll("li")];

  let queued = false;
  function update() {
    queued = false;
    const r = timeline.getBoundingClientRect();
    const mark = innerHeight * 0.55;
    const filled = Math.max(0, Math.min(r.height, mark - r.top));
    fill.style.transform = `scaleY(${filled / r.height})`;
    for (const li of items) li.classList.toggle("passed", li.getBoundingClientRect().top + 34 < mark);
  }
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update);
  update();
})();

(() => {
  const $ = (id) => document.getElementById(id);
  const tour = $("tour"),
    reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const scenes = [
    [
      "Old Delhi  /  Winter night",
      "Where can he<br>sleep tonight?",
      "An outreach worker has found a man sleeping outside. She can take him to a night shelter, but which one has room?",
      "Inside a shelter",
    ],
    [
      "Delhi  /  Night shelters",
      "A place to<br>get warm.",
      "Delhi has about 197 year-round shelters with bedding and blankets. If a shelter fills up before the van arrives, the search starts again.",
      "Try dispatching",
    ],
    [
      "Dispatch exercise  /  2 calls",
      "One spot at<br>Ajmeri Gate.",
      "Two people need shelter. Call 9 can reach either shelter. Call 17 can only reach Ajmeri Gate. Who gets its last spot?",
      "See the other plan",
    ],
    [
      "RAEN  /  Shared reservations",
      "Two people<br>get inside.",
      "RAEN checks all 18 calls together. Moving Call 9 just 98 metres farther frees a spot for Call 17. Hold the beds before the vans leave.",
      "Open dispatch",
    ],
  ];
  const brand = document.querySelector("header .brand").cloneNode(true);
  tour.querySelector(".brand").replaceWith(brand);
  let step = 0,
    choice = null,
    tl,
    prevFocus,
    startX;
  const dots = scenes.map((scene, i) => {
    const b = document.createElement("button");
    b.setAttribute("aria-label", "Scene " + (i + 1));
    b.onclick = () => show(i);
    $("progress").append(b);
    return b;
  });
  function show(i) {
    step = i;
    choice = null;
    const [label, title, copy, cta] = scenes[i];
    $("cue").textContent = label;
    $("sceneTitle").innerHTML = title;
    $("line").textContent = copy;
    $("next").textContent = cta;
    $("prev").hidden = !i;
    $("next").hidden = i === 2;
    $("decide").hidden = i !== 2;
    $("filmActions").hidden = false;
    dots.forEach((d, j) => d.setAttribute("aria-current", i === j));
    tour.dataset.scene = i;
    tl?.kill();
    tl = gsap.timeline({ defaults: { ease: "power2.out" } });
    const t = reduced.matches ? 0 : 0.5;
    tl.to("#street", { opacity: i === 0 ? 1 : 0, duration: t }, 0)
      .to("#inside", { opacity: i === 1 ? 1 : 0, duration: t }, 0)
      .to("#schematic", { opacity: i >= 2 ? 1 : 0, duration: t }, 0)
      .fromTo(
        "#scriptCopy > *",
        { opacity: 0, y: reduced.matches ? 0 : 15 },
        { opacity: 1, y: 0, stagger: t * 0.15, duration: t },
        0,
      );
    if (i === 2) $("decide").firstElementChild.focus({ preventScroll: true });
    if (i >= 2) diagram(i === 3 ? 17 : null);
    tour.scrollTop = 0;
  }
  function diagram(pick) {
    const both = pick === 17,
      first = pick === 9;
    $("possibilities").style.opacity = pick ? 0 : 0.85;
    $("high").textContent = both ? "Call 9" : "1 spot open";
    $("low").textContent = both ? "Call 17" : first ? "Call 9" : "1 spot open";
    $("lonely").style.opacity = first ? 1 : 0;
    $("extra").style.opacity = both ? 1 : 0;
    for (const [path, on] of [
      ["firstPath", first],
      ["altPath", both],
      ["lastPath", both],
    ]) {
      const node = $(path),
        len = node.getTotalLength();
      gsap.killTweensOf(node);
      node.style.opacity = on ? 1 : 0;
      node.style.strokeDasharray = len;
      gsap.fromTo(
        node,
        { strokeDashoffset: len },
        {
          strokeDashoffset: on ? 0 : len,
          duration: on && !reduced.matches ? 0.65 : 0,
          ease: "power2.inOut",
        },
      );
    }
  }
  tour.querySelectorAll("[data-choice]").forEach(
    (b) =>
      (b.onclick = () => {
        choice = Number(b.dataset.choice);
        diagram(choice);
        $("decide").hidden = true;
        $("next").hidden = false;
        $("sceneTitle").innerHTML =
          choice === 9
            ? "Call 17 is<br>still outside."
            : "Both teams<br>have a place.";
        $("line").textContent =
          choice === 9
            ? "Fatehpuri still has space, but it’s too far for Call 17. Call 9 could have gone there instead."
            : "Call 17 gets the only place within reach. Call 9 travels 98 metres farther to Fatehpuri.";
        $("next").textContent =
          choice === 9 ? "See the fix" : "See how RAEN works";
        $("next").focus({ preventScroll: true });
      }),
  );
  function open() {
    prevFocus = document.activeElement;
    tour.showModal();
    show(0);
    $("sceneTitle").setAttribute("tabindex", "-1");
    $("sceneTitle").focus({ preventScroll: true });
  }
  function close() {
    tour.close();
    if (prevFocus === $("replayTour")) prevFocus.focus();
    else
      document
        .querySelector("nav [aria-current=true]")
        ?.focus({ preventScroll: true });
  }
  function next() {
    if (step === 2 && !choice) return;
    if (step === 3) close();
    else show(step + 1);
  }
  function back() {
    if (step) show(choice ? step : step - 1);
  }
  $("replayTour").onclick = open;
  $("skip").onclick = close;
  $("next").onclick = next;
  $("prev").onclick = back;
  $("facts").onclick = () => $("context").showModal();
  tour.onkeydown = (e) => {
    if (e.key === "ArrowRight") next();
    if (e.key === "ArrowLeft") back();
  };
  tour.addEventListener(
    "touchstart",
    (e) => {
      startX = e.changedTouches[0].clientX;
    },
    { passive: true },
  );
  tour.addEventListener(
    "touchend",
    (e) => {
      const d = e.changedTouches[0].clientX - startX;
      if (Math.abs(d) > 75) d < 0 ? next() : back();
    },
    { passive: true },
  );
  if (!location.hash || location.hash === "#demo") open();
})();

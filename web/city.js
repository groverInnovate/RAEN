(() => {
  const el = (id) => document.getElementById(id);
  let s,
    map,
    socket,
    busy = false,
    offset = 0,
    toastTimer;
  let view = "dispatch",
    selected = 16,
    site = 8,
    before = false,
    overview = false,
    adding = false;
  const vans = [];
  const markers = [];
  const source = "delhi";
  function layer(name, type, paint, filter) {
    return {
      id: name,
      source,
      "source-layer": name.split("-")[0],
      type,
      paint,
      ...(filter ? { filter } : {}),
    };
  }
  const style = {
    version: 8,
    sources: {
      delhi: {
        type: "vector",
        tiles: [location.origin + "/tiles/{x}-{y}.pbf"],
        minzoom: 11,
        maxzoom: 12,
        bounds: [77.1681, 28.615, 77.342, 28.766],
        attribution:
          '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
      },
      replay: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
    },
    layers: [
      {
        id: "base",
        type: "background",
        paint: { "background-color": "#132831" },
      },
      layer("landcover", "fill", { "fill-color": "#183b39" }),
      layer("park", "fill", { "fill-color": "#183b39" }),
      layer("water", "fill", { "fill-color": "#15435b" }),
      layer("transportation", "line", {
        "line-color": "#213943",
        "line-width": 2,
      }),
      layer(
        "transportation-major",
        "line",
        { "line-color": "#32515c", "line-width": 5 },
        ["in", "class", "primary", "trunk", "motorway", "secondary"],
      ),
      layer(
        "transportation-rail",
        "line",
        { "line-color": "#3a5159", "line-width": 1, "line-dasharray": [2, 3] },
        ["==", "class", "rail"],
      ),
      {
        id: "border",
        type: "line",
        source: "replay",
        paint: { "line-width": 8, "line-color": "#10212a" },
      },
      {
        id: "links",
        type: "line",
        source: "replay",
        paint: { "line-width": 4, "line-color": ["get", "color"] },
      },
    ],
  };
  const shelterIcon =
    '<svg width="19" height="19" viewBox="0 0 20 20" fill="currentColor"><path d="M1 9 10 1l9 8v10h-6v-7H7v7H1z"/></svg>';
  const id = (i) => String(i + 1).padStart(2, "0");
  const indices = () => s.calls.map((_, i) => i);
  const target = (j) => (j == null ? "Waiting" : s.sites[j].label);
  const changed = () => indices().filter((i) => s.greedy[i] !== s.optimal[i]);
  const waiting = (arr) => arr.filter((j) => j === null).length;
  const status = (i) =>
    ({ held: "Bed held", travel: "On the way", in: "Checked in" })[
      s.bookings[i]?.status
    ] || (s.optimal[i] === null ? "Waiting" : "Proposed");
  const shortDate = (day) =>
    new Date(day + "T00:00:00").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const button = (action, text, cls = "text") =>
    `<button class="${cls}" data-act="${action}">${text}</button>`;
  const heading = (tag, title, body, ok = false) =>
    `<div class="lead"><div class="eyebrow ${ok ? "ok" : ""}">${tag}</div><h1>${title}</h1><p>${body}</p></div><div class="body">`;
  const countText = (n, single, many = single + "s") =>
    n + " " + (n === 1 ? single : many);
  const clock = (i) => `<span data-clock="${i}"></span>`;
  function timeLeft() {
    document.querySelectorAll("[data-clock]").forEach((node) => {
      const t = Math.max(
        0,
        Math.ceil(
          s.bookings[node.dataset.clock].until - Date.now() / 1000 - offset,
        ),
      );
      node.textContent = Math.floor(t / 60) + "m " + (t % 60) + "s left";
    });
  }
  function toast(msg) {
    clearTimeout(toastTimer);
    el("message").textContent = msg;
    el("message").hidden = false;
    toastTimer = setTimeout(() => (el("message").hidden = true), 4600);
  }
  function row(i, detail) {
    const j = s.optimal[i];
    return `<button class="row" data-call="${i}"><i class="number ${j === null ? "hot" : ""}">${id(i)}</i><span><b>Call ${i + 1} · ${target(j)}</b><small>${detail}</small></span><b>→</b></button>`;
  }
  function dispatchDesk() {
    const n = s.calls.length,
      a = waiting(s.greedy),
      b = waiting(s.optimal);
    const booked = Object.keys(s.bookings).length,
      free = n - b - booked;
    const moved = changed().filter((i) => s.greedy[i] != null);
    const found = changed().filter((i) => s.greedy[i] == null);
    let title, body;
    if (found.length) {
      title =
        a === 1
          ? "One person is still waiting."
          : a + " people are still waiting.";
      body =
        `Giving each team the nearest bed leaves ${a === 1 ? "Call " + (found[0] + 1) : a + " calls"} without a place. ` +
        (b === 0
          ? "RAEN can fit everyone by changing " +
            countText(moved.length, "tentative assignment") +
            "."
          : "RAEN can find " +
            countText(a - b, "more place") +
            " by moving tentative assignments.");
    } else if (b) {
      title =
        countText(b, "call") +
        " still " +
        (b === 1 ? "needs" : "need") +
        " a bed.";
      body =
        "No more beds within 1.6 km. Check closures or seek help farther out.";
    } else if (free) {
      title = "Every call has a match.";
      body =
        "Review the proposed shelters and hold the beds before teams leave.";
    } else {
      const arrived = Object.values(s.bookings).filter(
        (x) => x.status === "in",
      ).length;
      title =
        arrived === n ? "Everyone has checked in." : "Every call has a bed.";
      body =
        `${arrived} of ${n} checked in. ` +
        (arrived === n
          ? "The shift is complete."
          : "Field teams can now leave for their assigned shelters. Unclaimed holds expire after ten minutes.");
    }
    if (
      found.length === 1 &&
      a === 1 &&
      moved.length === 1 &&
      s.greedy[moved[0]] === s.optimal[found[0]]
    ) {
      const i = found[0],
        j = moved[0];
      title = before
        ? `Call ${i + 1} is left outside.`
        : `A bed for Call ${i + 1}.`;
      body = before
        ? `Call ${j + 1} takes the last spot at ${target(s.optimal[i])}. The other open shelter is too far for Call ${i + 1}.`
        : `Move Call ${j + 1} to ${target(s.optimal[j])} so Call ${i + 1} can use the last spot at ${target(s.optimal[i])}.`;
    }
    let html = heading(
      "Delhi · " + n + " calls for shelter",
      title,
      body,
      before ? !a : !b,
    );
    if (found.length) {
      const f = found[0];
      const nearby = s.sites
        .map((l, j) => [l, j])
        .filter(([, j]) => s.costs[f][j] != null);
      html += `<details class="why"><summary>Why this change?</summary>
      <p>Only ${nearby.length} shelters are in range. Here’s where the nearest-first plan runs out of beds.</p>
      ${nearby.map(([l, j]) => `<div class="row"><b>${l.label}</b><small>${s.closed.includes(l.code) ? "Closed" : !l.slots ? (l.occupied === null ? "Missing report" : l.occupied >= l.capacity ? `${l.occupied} reported for ${l.capacity} places` : "No simulated beds") : `${s.greedy.filter((x) => x === j).length} of ${l.slots} beds assigned`}</small></div>`).join("")}
      <p>We scale reported spare capacity to create a shortage for this exercise. Distances are straight lines.</p></details>`;
      if (before) return html + button("suggest", "Show RAEN plan", "primary");
      html += '<div class="summary">';
      for (const i of moved) {
        const from = s.greedy[i],
          to = s.optimal[i];
        const diff = s.costs[i][to] - s.costs[i][from];
        html += row(
          i,
          `From ${target(from)} · ${Math.abs(diff)} m ${diff >= 0 ? "farther" : "closer"}.`,
        );
      }
      for (const i of found)
        html += row(
          i,
          `Previously waiting · ${s.costs[i][s.optimal[i]]} m away`,
        );
      html += `<div class="pair total"><span>Calls with a bed</span><span>${n - a} → ${n - b} of ${n}</span></div></div>`;
    }
    if (free)
      html +=
        button(
          "reserve",
          "Hold " + countText(free, "bed") + " for 10 minutes",
          "primary",
        ) + "<small>Unused holds expire automatically.</small>";
    else if (booked) html += button("field", "Open field teams", "primary");
    html += `<div class="buttons">${button("all", overview ? "Show key calls" : "All " + n + " calls")}${button("add", adding ? "Cancel pickup" : "+ Add pickup")}</div>`;
    if (overview || b || !free)
      html += indices()
        .filter((i) => overview || s.optimal[i] === null || !free)
        .sort(
          (i, j) =>
            Number(s.optimal[j] === null) - Number(s.optimal[i] === null),
        )
        .map((i) => row(i, status(i)))
        .join("");
    return html;
  }
  function teams() {
    const i = selected,
      b = s.bookings[i],
      j = s.optimal[i];
    let html = heading(
      "Field teams",
      "Call " + (i + 1) + " · " + status(i),
      j === null
        ? "No suitable bed is open within 1.6 km. Contact dispatch before leaving."
        : `${target(j)} is ${s.costs[i][j]} m from the pickup in a straight line. ` +
            (b ? "" : "Wait for dispatch to hold this bed."),
      !!b,
    );
    if (b?.status === "held")
      html +=
        clock(i) + button("depart", "Start trip to " + target(j), "primary");
    if (b?.status === "travel")
      html +=
        "<p>The shelter is expecting this team. The bed stays reserved until check-in or release.</p>" +
        button("desk", "Open receiving desk", "primary");
    if (b && b.status !== "in")
      html += button("release", "Release this bed", "text danger");
    if (!b) html += button("back", "Return to dispatch", "primary");
    html +=
      "<h3>All calls</h3>" +
      indices()
        .map((k) => row(k, status(k)))
        .join("");
    return html;
  }
  function shelters() {
    const loc = s.sites[site],
      closed = s.closed.includes(loc.code);
    const people = indices().filter((i) => s.bookings[i]?.site === site);
    const locked = people.some((i) => s.bookings[i].status !== "held");
    let html = heading(
      "Shelter desk · NS " + loc.code,
      loc.label,
      closed
        ? "Closed for this exercise."
        : `${people.length} of ${loc.slots} simulated beds committed. ` +
            (people.length
              ? "Check in a team when it arrives."
              : "No teams expected yet."),
      !closed,
    );
    html +=
      '<select id="locations" aria-label="Choose a shelter">' +
      s.sites
        .map(
          (l, j) =>
            `<option value="${j}" ${j === site ? "selected" : ""}>${l.label} · ${l.slots} beds</option>`,
        )
        .join("") +
      "</select>";
    for (const i of people) {
      html += row(i, status(i));
      if (s.bookings[i].status === "travel")
        html += button("arrive-" + i, "Check in Call " + (i + 1), "primary");
    }
    html += `<h3>Night of ${shortDate(s.dates[s.night])}</h3><p>Delhi reported ${loc.occupied ?? "unknown"} occupants for a capacity of ${loc.capacity}. The simulation scales spare capacity down to at most two beds.</p>`;
    if (locked)
      html +=
        "<small>A team is travelling or checked in. Its bed is protected against closure.</small>";
    else
      html += button(
        "toggle",
        closed ? "Reopen shelter" : "Close shelter and release holds",
        "text danger",
      );
    return html;
  }
  function log() {
    return (
      heading(
        "Shared shift",
        "Activity",
        "Shift log · Indian Standard Time",
        true,
      ) +
      (s.events.length
        ? s.events
            .map(
              (e) =>
                `<div class="row"><span>${e.text}</span><small>${new Date(e.at * 1000).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" })}</small></div>`,
            )
            .join("")
        : "<p>No actions yet. Hold beds in Dispatch to begin.</p>") +
      button("back", "Return to dispatch", "primary")
    );
  }
  function render() {
    if (!s) return;
    if (!changed().length) before = false;
    if (selected >= s.calls.length) selected = 16;
    document
      .querySelectorAll("[data-view]")
      .forEach((b) => b.setAttribute("aria-current", view === b.dataset.view));
    el("story").innerHTML =
      { dispatch: dispatchDesk, teams, shelters, log }[view]() + "</div>";
    el("setup").textContent = shortDate(s.dates[s.night]) + "  ·  Change shift";
    if (!el("settings").open)
      el("night").replaceChildren(
        ...s.dates.map(
          (d, i) => new Option(shortDate(d), i, false, i === s.night),
        ),
      );
    timeLeft();
    draw();
  }
  function navigate(next) {
    view = next;
    before = false;
    adding = false;
    overview = false;
    history.replaceState(null, "", "#" + next);
    el("panel").scrollTop = 0;
    window.scrollTo(0, 0);
    render();
  }
  function apply(next) {
    if (!s || next.revision > s.revision) {
      offset = next.now - Date.now() / 1000;
      s = next;
      render();
    }
  }
  async function request(action, params = {}) {
    if (action && busy) return;
    if (action) busy = true;
    try {
      const res = await fetch(
        "/api/shift",
        action
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ revision: s.revision, action, ...params }),
            }
          : { cache: "no-store" },
      );
      const next = await res.json();
      if (next.revision !== undefined) apply(next);
      if (!res.ok) {
        toast(next.error);
        return;
      }
      if (action) {
        if (action === "reset") {
          selected = 16;
          site = 8;
          navigate("dispatch");
        }
        if (action === "reserve") {
          before = false;
          overview = false;
          render();
        }
        toast(next.events[0]?.text || "New shift started");
      }
    } catch {
      toast("Connection lost. Check the shared shift before retrying.");
    } finally {
      if (action) busy = false;
    }
  }
  function connect() {
    socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/updates",
    );
    socket.onopen = () => {
      el("sync").classList.add("online");
      el("sync").textContent = "Desks connected";
      request();
    };
    socket.onmessage = (e) => {
      if (!s || Number(e.data) > s.revision) request();
    };
    socket.onclose = () => {
      el("sync").classList.remove("online");
      el("sync").textContent = "Reconnecting…";
      setTimeout(connect, 4500);
    };
  }
  function pin(point, cls, html, title, click) {
    const b = document.createElement("button");
    b.className = cls;
    b.innerHTML = html;
    b.title = title;
    b.setAttribute("aria-label", title);
    b.onclick = click;
    const marker = new maplibregl.Marker({ element: b })
      .setLngLat(point)
      .addTo(map);
    markers.push(marker);
    return marker;
  }
  function draw() {
    const plan = before ? s.greedy : s.optimal;
    const highlight = changed();
    const focus =
      !overview &&
      !adding &&
      view !== "log" &&
      (view !== "dispatch" || (highlight.length && highlight.length <= 5));
    const calls = !focus
      ? indices()
      : view === "teams"
        ? [selected]
        : view === "shelters"
          ? indices().filter((i) => plan[i] === site)
          : highlight;
    const sites = !focus
      ? s.sites.map((_, j) => j)
      : view === "shelters"
        ? [site]
        : [
            ...new Set(
              calls
                .flatMap((i) => [s.greedy[i], s.optimal[i]])
                .filter((j) => j != null),
            ),
          ];
    el("chooser").hidden = view !== "dispatch" || !highlight.length || adding;
    el("before").setAttribute("aria-pressed", before);
    el("after").setAttribute("aria-pressed", !before);
    el("extent").textContent = focus
      ? "All calls"
      : overview
        ? "Focus"
        : "Fit map";
    el("links").textContent = before
      ? "Nearest first"
      : Object.keys(s.bookings).length
        ? "Assignments"
        : "Proposed beds";
    el("mapnote").textContent = adding
      ? "Select a pickup point on the map."
      : "";
    el("stage").classList.toggle("focus", !!focus);
    if (!map) {
      el("mapnote").textContent =
        "WebGL unavailable. Use the call list to review placements.";
      return;
    }
    if (!map.getSource("replay")) return;
    map.getCanvas().style.cursor = adding ? "crosshair" : "";
    markers.splice(0).forEach((m) => m.remove());
    vans.length = 0;
    const coords = [],
      features = [];
    for (const j of sites) {
      const loc = s.sites[j];
      coords.push(loc.point);
      pin(
        loc.point,
        "pin" + (!loc.slots ? " off" : ""),
        shelterIcon + `<span>${loc.label}</span>`,
        loc.label + " shelter",
        () => {
          site = j;
          navigate("shelters");
        },
      );
    }
    for (const i of calls) {
      const from = s.calls[i],
        j = plan[i],
        b = s.bookings[i];
      coords.push(from);
      pin(
        from,
        "pickup" + (j === null ? " waiting" : ""),
        id(i) +
          (focus
            ? `<span>Call ${i + 1}${j === null ? " · Waiting" : ""}</span>`
            : ""),
        "Call " + (i + 1) + " · " + target(j),
        () => {
          selected = i;
          navigate("teams");
        },
      );
      if (j === null) continue;
      const to = s.sites[j].point;
      features.push({
        type: "Feature",
        properties: { color: before ? "#ffab6c" : "#73e3be" },
        geometry: { type: "LineString", coordinates: [from, to] },
      });
      if (b?.status === "travel") {
        const marker = pin(
          from,
          "van",
          '<svg viewBox="0 0 24 18" width="20" fill="white"><path d="M1 2h13v11H1zm14 4h4l4 5v2h-8z"/><circle cx="5" cy="15" r="2"/><circle cx="18" cy="15" r="2"/></svg>',
          "Team " + (i + 1) + " · simulated trip",
          () => {
            selected = i;
            navigate("teams");
          },
        );
        vans.push({ marker, from, to, started: b.started });
      }
    }
    map.getSource("replay").setData({ type: "FeatureCollection", features });
    if (coords.length === 1) map.jumpTo({ center: coords[0], zoom: 14 });
    else if (coords.length) {
      const bounds = new maplibregl.LngLatBounds();
      coords.forEach((p) => bounds.extend(p));
      const side = focus
        ? Math.min(164, map.getContainer().clientWidth * 0.31)
        : 30;
      map.fitBounds(bounds, {
        padding: { top: 85, bottom: 90, left: side, right: side },
        duration: 0,
        maxZoom: 15,
      });
    }
  }
  function init() {
    try {
      map = new maplibregl.Map({
        container: "map",
        style,
        center: [77.22, 28.658],
        zoom: 13,
        maxBounds: [
          [77.168, 28.615],
          [77.341, 28.765],
        ],
        minZoom: 11,
        maxZoom: 16,
        dragRotate: false,
        attributionControl: false,
      });
      map.addControl(new maplibregl.AttributionControl({ compact: false }));
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
      map.on("load", () => {
        for (const [name, x, y] of [
          ["CIVIL LINES", 77.229, 28.684],
          ["KAROL BAGH", 77.19, 28.651],
          ["RED FORT", 77.242, 28.654],
          ["OLD DELHI", 77.232, 28.648],
          ["YAMUNA", 77.257, 28.665],
          ["CHANDNI CHOWK", 77.232, 28.656],
          ["PAHARGANJ", 77.212, 28.643],
          ["JAMA MASJID", 77.234, 28.65],
          ["DARYAGANJ", 77.241, 28.645],
        ]) {
          const tag = document.createElement("div");
          tag.className = "district";
          tag.textContent = name;
          new maplibregl.Marker({ element: tag }).setLngLat([x, y]).addTo(map);
        }
        if (s) draw();
      });
      let resizing;
      map.on("resize", () => {
        clearTimeout(resizing);
        resizing = setTimeout(() => {
          if (s) draw();
        }, 140);
      });
      map.on("click", (e) => {
        if (!adding) return;
        adding = false;
        overview = true;
        render();
        request("add", { point: e.lngLat.toArray() });
      });
    } catch {
      map = null;
    }
    setInterval(() => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      for (const { marker, from, to, started } of vans) {
        const progress = Math.max(
          0,
          Math.min(0.92, (Date.now() / 1000 + offset - started) / 30),
        );
        marker.setLngLat(from.map((v, k) => v + (to[k] - v) * progress));
      }
    }, 150);
    setInterval(timeLeft, 1000);
    setInterval(() => {
      if (socket?.readyState !== 1) request();
    }, 6000);
    view = ["teams", "log", "shelters"].includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : "dispatch";
    request();
    connect();
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn || !s) return;
    const { act, call, view: next } = btn.dataset;
    if (next) {
      navigate(next);
      return;
    }
    if (call !== undefined) {
      selected = Number(call);
      navigate("teams");
      return;
    }
    if (!act) return;
    if (act === "suggest") {
      before = false;
      render();
    }
    if (act === "back") navigate("dispatch");
    if (act === "field") navigate("teams");
    if (act === "desk") {
      site = s.optimal[selected];
      navigate("shelters");
    }
    if (act === "add") {
      adding = !adding;
      overview = adding;
      render();
      el("stage").scrollIntoView({ block: "nearest" });
    }
    if (act === "all") {
      overview = !overview;
      render();
      if (overview)
        el("story")
          .querySelector(".buttons + .row")
          ?.scrollIntoView({ block: "nearest" });
    }
    if (act === "toggle") request("toggle", { code: s.sites[site].code });
    if (act === "reserve") request("reserve");
    if (act === "depart" || act === "release") request(act, { call: selected });
    if (act.startsWith("arrive-"))
      request("arrive", { call: Number(act.split("-")[1]) });
  });
  el("story").onchange = (e) => {
    if (e.target.id === "locations") {
      site = Number(e.target.value);
      render();
    }
  };
  el("before").onclick = () => {
    before = true;
    render();
  };
  el("after").onclick = () => {
    before = false;
    render();
  };
  el("extent").onclick = () => {
    if (s) {
      overview = !overview;
      render();
    }
  };
  el("guide").onclick = () => el("about").showModal();
  el("setup").onclick = () => {
    if (s) el("settings").showModal();
  };
  el("reset").onclick = () => {
    el("settings").close();
    request("reset", { night: Number(el("night").value) });
  };
  init();
})();

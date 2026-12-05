/*
 * Lane labels: when a swimmer touches after the final lap, a label with place, club logo/flag and name
 * appears on their lane in camera perspective. All labels hide again when the heat is finished
 * (overall results available). Geometry: see lane-geometry.js, set up with ?calibrate=1.
 */

const FLAT_HEIGHT = 100; // px height of a label before it is transformed onto the lane

const DEMO_NAMES = [
    "Johannes Liebmann", "Oliver Klement", "Lukas Märtens", "Luca Schöttge", "Arne Schubert",
    "Florian Wellbrock", "Bernd Berkhahn", "Stefan Döbler", "Anna Elendt", "Isabel Gose"
];

const urlParams = new URLSearchParams(window.location.search);
const settings = Helper.getSettings();
const CALIBRATE = urlParams.get("calibrate") === "1";
// test in OBS without live data: loop = animation in a loop, static = all labels shown; grid=1 adds the lane grid
const TEST_MODES = ["loop", "static"];
const TEST = TEST_MODES.includes(urlParams.get("test")) ? urlParams.get("test")
    : urlParams.get("demo") === "1" ? "loop" : null;
const GRID = urlParams.get("grid") === "1";
const MEETING = settings.meeting;

let firstLane = settings.firstLane;
let numOfLanes = settings.numOfLanes;
let cfg = LaneConfig.load();

let labels = [];           // index → {lane, el, name, place, marker, img, key}
let heat = null;
let heatDone = false;
const teams = new Map();   // team id → team | null (requested / unknown)

// ---------- labels ----------

function buildLabels() {
    const stage = document.getElementById("stage");
    stage.innerHTML = "";
    const template = document.getElementById("labelTemplate");
    labels = [];
    for (let i = 0; i < numOfLanes; i++) {
        const el = template.content.firstElementChild.cloneNode(true);
        el.dataset.lane = String(firstLane + i);
        const label = {
            lane: firstLane + i,
            el: el,
            name: el.querySelector(".lane-label-name"),
            place: el.querySelector(".lane-label-place"),
            marker: el.querySelector(".lane-label-marker"),
            img: el.querySelector(".lane-label-marker img"),
            key: null
        };
        label.img.addEventListener("error", () => {
            // broken logo: fall back to the flag if allowed, otherwise show nothing
            const flag = label.team && flagUrl(label.team.country);
            if (label.marker.classList.contains("logo") && cfg.marker === "logo" && flag) {
                label.marker.classList.replace("logo", "flag");
                label.img.src = flag;
            } else {
                label.marker.classList.add("empty");
            }
        });
        label.img.addEventListener("load", () => fitName(label));
        stage.appendChild(el);
        labels.push(label);
    }
    layout();
}

function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    const mapper = new LaneMapper(cfg, numOfLanes, w, h);
    if (!mapper.valid()) return mapper;
    const size = mapper.labelSize(FLAT_HEIGHT);
    labels.forEach((label, i) => {
        label.el.style.width = size.width + "px";
        label.el.style.height = size.height + "px";
        label.el.style.transform = mapper.labelTransform(i, size.width, size.height);
        fitName(label);
    });
    return mapper;
}

// shrink the name until it fits into the label
function fitName(label) {
    const el = label.name;
    let size = 60;
    el.style.fontSize = size + "px";
    while (el.scrollWidth > el.clientWidth && size > 26) {
        size -= 2;
        el.style.fontSize = size + "px";
    }
}

function markerFor(team) {
    if (!team || cfg.marker === "none") return null;
    const flag = flagUrl(team.country);
    if (cfg.marker === "flag") return flag ? {type: "flag", src: flag} : null;
    if (team.logo_url) return {type: "logo", src: team.logo_url};
    if (cfg.marker === "logo" && flag) return {type: "flag", src: flag};
    return null;
}

function setMarker(label, team) {
    label.team = team;
    const marker = markerFor(team);
    label.marker.classList.remove("logo", "flag");
    if (!marker) {
        label.marker.classList.add("empty");
        label.img.removeAttribute("src");
        return;
    }
    label.marker.classList.remove("empty");
    label.marker.classList.add(marker.type);
    if (label.img.getAttribute("src") !== marker.src) label.img.src = marker.src;
}

function showLabel(label, name, place, team) {
    const key = name + "|" + place + "|" + (team ? team._id : "") + "|" + cfg.marker;
    if (label.key !== key) {
        label.key = key;
        label.name.textContent = name;
        label.place.textContent = place;
        label.el.classList.remove("place-1", "place-2", "place-3");
        if (place <= 3) label.el.classList.add("place-" + place);
        setMarker(label, team);
        fitName(label);
    }
    label.el.classList.add("visible");
}

function hideLabel(label) {
    label.el.classList.remove("visible");
    label.key = null;
}

function hideAll() {
    labels.forEach(hideLabel);
}

function labelForLane(lane) {
    return labels[lane - firstLane];
}

// ---------- live data ----------

function isFinished(h) {
    return h.finished_at.getTime() > h.start_at.getTime();
}

function getTeam(id) {
    if (!id) return null;
    if (!teams.has(id)) {
        teams.set(id, null);
        Api.getTeam(id, (team) => {
            teams.set(id, team);
            for (const label of labels) {
                if (label.el.classList.contains("visible")) label.key = null; // re-render marker on next tick
            }
        }, () => console.log("team not found: " + id));
    }
    return teams.get(id);
}

function receiveStarts(data) {
    if (!data || data.length === 0) return;

    const newHeat = new Heat(data[0].heat);

    if (!heat || heat._id !== newHeat._id || heat.start_at.getTime() !== newHeat.start_at.getTime()) {
        console.log("new heat event: " + newHeat.event + "; heat: " + newHeat.number);
        hideAll();
        heat = newHeat;
        // opened after the heat was already finished: show nothing for it
        heatDone = isFinished(newHeat);
    } else if (!heatDone && isFinished(newHeat)) {
        console.log("heat finished, hiding lane labels");
        heat = newHeat;
        heatDone = true;
        hideAll();
    }

    if (heatDone) return;

    // only swimmers that touched after the final lap
    const finished = data
        .map(s => new Start(s))
        .map(s => ({start: s, result: s.getFinalResult()}))
        .filter(f => f.result && f.result.time);

    for (const f of finished) {
        const label = labelForLane(f.start.lane);
        if (!label) continue;
        const place = 1 + finished.filter(o => o.result.time < f.result.time).length;
        showLabel(label, f.start.athlete_name, place, getTeam(f.start.athlete_team));
    }
}

function tick() {
    Api.getCurrentStarts(MEETING, receiveStarts);
}

function startLive() {
    Api.getTeamsByMeeting(MEETING, (data) => {
        for (const team of data || []) teams.set(team._id, team);
    });
    tick();
    setInterval(tick, settings.refreshTime);
}

// ---------- demo / calibration ----------

const DEMO_TEAM = {_id: "demo", country: "GER"};

function showDemo() {
    labels.forEach((label, i) => showLabel(label, DEMO_NAMES[i % DEMO_NAMES.length], i + 1, DEMO_TEAM));
}

let demoTimers = [];

function animateDemo(onDone) {
    demoTimers.forEach(clearTimeout);
    demoTimers = [];
    hideAll();
    const order = labels.map((_, i) => i).sort(() => Math.random() - 0.5);
    order.forEach((i, place) => {
        demoTimers.push(setTimeout(() => {
            showLabel(labels[i], DEMO_NAMES[i % DEMO_NAMES.length], place + 1, DEMO_TEAM);
        }, 1200 + place * 700));
    });
    const end = 1200 + order.length * 700 + 3000;
    demoTimers.push(setTimeout(hideAll, end));
    demoTimers.push(setTimeout(() => onDone && onDone(), end + 1200));
}

function outputLink(test = null, grid = false) {
    const params = new URLSearchParams(window.location.search);
    ["calibrate", "calibrate_bg", "demo", "test", "grid"].forEach(p => params.delete(p));
    if (test) params.set("test", test);
    if (test && grid) params.set("grid", "1");
    params.set("first_lane", String(firstLane));
    params.set("lanes", String(numOfLanes));
    LaneConfig.writeParams(params, cfg);
    const base = window.location.href.split("?")[0].split("#")[0];
    return base + "?" + params.toString();
}

function setupCalibration() {
    document.body.classList.add("calibrate");
    document.body.appendChild(document.getElementById("calibrationTemplate").content.cloneNode(true));

    const panel = document.getElementById("panel");
    const canvas = document.getElementById("grid");
    const linkOutput = document.getElementById("linkOutput");
    const demoInput = document.getElementById("demoInput");
    const linkModeInput = document.getElementById("linkModeInput");
    const linkGridInput = document.getElementById("linkGridInput");
    const currentLink = () => outputLink(linkModeInput.value || null, linkGridInput.checked);

    const handles = [
        {name: "oben links", i: 0}, {name: "oben rechts", i: 1},
        {name: "unten rechts", i: 2}, {name: "unten links", i: 3},
        {name: "alles verschieben", i: -1}
    ].map(h => {
        const el = document.createElement("div");
        el.className = "handle" + (h.i < 0 ? " move" : "");
        el.innerHTML = "<span></span>";
        el.querySelector("span").textContent = h.name;
        document.body.appendChild(el);
        return Object.assign(h, {el});
    });
    let selected = handles[0];

    function refresh(save = true) {
        const mapper = layout();
        drawGrid(canvas, mapper);
        const w = window.innerWidth, h = window.innerHeight;
        const c = cfg.corners;
        for (const handle of handles) {
            let x, y;
            if (handle.i >= 0) {
                x = c[2 * handle.i];
                y = c[2 * handle.i + 1];
            } else {
                x = (c[0] + c[2] + c[4] + c[6]) / 4;
                y = (c[1] + c[3] + c[5] + c[7]) / 4;
            }
            handle.el.style.left = x / 100 * w + "px";
            handle.el.style.top = y / 100 * h + "px";
            handle.el.classList.toggle("selected", handle === selected);
        }
        panel.querySelectorAll("[data-cfg]").forEach(input => {
            const out = input.parentElement.querySelector("output");
            if (out) out.textContent = LaneConfig.format(input.dataset.cfg, cfg[input.dataset.cfg]);
        });
        linkOutput.value = currentLink();
        if (save) {
            LaneConfig.save(cfg);
            const params = new URLSearchParams(window.location.search);
            params.set("first_lane", String(firstLane));
            params.set("lanes", String(numOfLanes));
            LaneConfig.writeParams(params, cfg);
            history.replaceState(null, "", "?" + params.toString());
        }
    }

    function moveHandle(handle, dx, dy) {
        const c = cfg.corners;
        const idx = handle.i >= 0 ? [handle.i] : [0, 1, 2, 3];
        for (const i of idx) {
            c[2 * i] = Math.min(Math.max(c[2 * i] + dx, -50), 150);
            c[2 * i + 1] = Math.min(Math.max(c[2 * i + 1] + dy, -50), 150);
        }
        refresh();
    }

    // dragging
    for (const handle of handles) {
        handle.el.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            selected = handle;
            handle.el.setPointerCapture(e.pointerId);
            let last = [e.clientX, e.clientY];
            const move = (ev) => {
                const dx = (ev.clientX - last[0]) / window.innerWidth * 100;
                const dy = (ev.clientY - last[1]) / window.innerHeight * 100;
                last = [ev.clientX, ev.clientY];
                moveHandle(handle, dx, dy);
            };
            const up = () => {
                handle.el.removeEventListener("pointermove", move);
                handle.el.removeEventListener("pointerup", up);
            };
            handle.el.addEventListener("pointermove", move);
            handle.el.addEventListener("pointerup", up);
            refresh(false);
        });
    }

    // keyboard: arrows nudge the selected handle, H toggles the panel
    window.addEventListener("keydown", (e) => {
        if (e.target.matches("input, select, textarea")) return;
        const step = e.shiftKey ? 1 : 0.1;
        const d = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[e.key];
        if (d) {
            e.preventDefault();
            moveHandle(selected, d[0], d[1]);
        } else if (e.key === "h" || e.key === "H") {
            panel.classList.toggle("collapsed");
        }
    });

    // config inputs
    panel.querySelectorAll("[data-cfg]").forEach(input => {
        const key = input.dataset.cfg;
        input.value = cfg[key];
        input.addEventListener("input", () => {
            const v = LaneConfig.parse(key, input.value);
            if (v === undefined) return;
            cfg[key] = v;
            if (key === "labelStart" && cfg.labelEnd < v) cfg.labelEnd = v;
            if (key === "labelEnd" && cfg.labelStart > v) cfg.labelStart = v;
            panel.querySelector('[data-cfg="labelStart"]').value = cfg.labelStart;
            panel.querySelector('[data-cfg="labelEnd"]').value = cfg.labelEnd;
            if (key === "marker" && demoInput.checked) {
                labels.forEach(l => l.key = null);
                showDemo();
            }
            refresh();
        });
    });

    const firstLaneInput = document.getElementById("firstLaneInput");
    const lanesInput = document.getElementById("lanesInput");
    firstLaneInput.value = firstLane;
    lanesInput.value = numOfLanes;
    const laneChange = () => {
        const fl = parseInt(firstLaneInput.value), n = parseInt(lanesInput.value);
        if (!Number.isFinite(fl) || !Number.isFinite(n) || n < 1 || n > 10) return;
        firstLane = fl;
        numOfLanes = n;
        buildLabels();
        if (demoInput.checked) showDemo();
        refresh();
    };
    firstLaneInput.addEventListener("input", laneChange);
    lanesInput.addEventListener("input", laneChange);

    demoInput.addEventListener("change", () => demoInput.checked ? showDemo() : hideAll());
    document.getElementById("animateButton").addEventListener("click", () => {
        animateDemo(() => demoInput.checked && showDemo());
    });
    document.getElementById("resetButton").addEventListener("click", () => {
        cfg = structuredClone(LaneConfig.DEFAULTS);
        panel.querySelectorAll("[data-cfg]").forEach(input => input.value = cfg[input.dataset.cfg]);
        refresh();
    });
    document.getElementById("collapseButton").addEventListener("click", () => panel.classList.toggle("collapsed"));
    document.getElementById("copyButton").addEventListener("click", () => {
        linkOutput.select();
        if (navigator.clipboard) {
            navigator.clipboard.writeText(linkOutput.value).catch(() => document.execCommand("copy"));
        } else {
            document.execCommand("copy");
        }
    });

    // background image: ?calibrate_bg=<url>, file or pasted screenshot
    if (urlParams.get("calibrate_bg")) {
        document.body.style.backgroundImage = "url(" + JSON.stringify(urlParams.get("calibrate_bg")) + ")";
    }
    const setBackground = (file) => {
        if (file) document.body.style.backgroundImage = "url(" + URL.createObjectURL(file) + ")";
    };
    document.getElementById("backgroundInput").addEventListener("change", (e) => setBackground(e.target.files[0]));
    window.addEventListener("paste", (e) => {
        for (const item of e.clipboardData.items) {
            if (item.type.startsWith("image/")) setBackground(item.getAsFile());
        }
    });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => {
        e.preventDefault();
        setBackground(e.dataTransfer.files[0]);
    });

    window.addEventListener("resize", () => refresh(false));

    const linkChange = () => {
        linkGridInput.disabled = !linkModeInput.value;
        linkOutput.value = currentLink();
    };
    linkModeInput.addEventListener("change", linkChange);
    linkGridInput.addEventListener("change", linkChange);

    if (demoInput.checked) showDemo();
    refresh(false);
    linkChange();
}

function setupTest() {
    if (GRID) {
        const canvas = document.createElement("canvas");
        canvas.id = "grid";
        document.body.appendChild(canvas);
        const draw = () => drawGrid(canvas, layout());
        window.addEventListener("resize", draw);
        draw();
    }
    if (TEST === "static") {
        showDemo();
    } else {
        const loop = () => animateDemo(() => setTimeout(loop, 1500));
        loop();
    }
}

function drawGrid(canvas, mapper) {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!mapper.valid()) return;

    const steps = 48;
    const line = (fn) => {
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
            const [x, y] = fn(s / steps);
            s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
    };
    const cols = cfg.laneAxis === "cols";
    const at = (a, b) => cols ? mapper.point(a, b) : mapper.point(b, a); // a: across lanes, b: along

    // outline + lane separators
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255, 214, 0, 0.95)";
    for (let i = 0; i <= numOfLanes; i++) line(t => at(i / numOfLanes, t));
    line(t => at(t, 0));
    line(t => at(t, 1));

    // label areas
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(0, 224, 255, 0.9)";
    labels.forEach((_, i) => {
        const r = mapper.labelRect(i);
        line(t => mapper.point(r.u0 + (r.u1 - r.u0) * t, r.v0));
        line(t => mapper.point(r.u1, r.v0 + (r.v1 - r.v0) * t));
        line(t => mapper.point(r.u1 - (r.u1 - r.u0) * t, r.v1));
        line(t => mapper.point(r.u0, r.v1 - (r.v1 - r.v0) * t));
    });
    ctx.setLineDash([]);

    // lane numbers
    ctx.font = "bold 16px sans-serif";
    ctx.fillStyle = "#ffd600";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    labels.forEach((label, i) => {
        const slot = mapper.slotOf(i);
        const [x, y] = at((slot + 0.5) / numOfLanes, 0.03);
        ctx.fillText(String(label.lane), x, y);
    });
}

// ---------- start ----------

document.addEventListener("DOMContentLoaded", () => {
    buildLabels();
    window.addEventListener("resize", () => layout());

    if (CALIBRATE) {
        setupCalibration();
    } else if (TEST) {
        setupTest();
    } else {
        startLive();
    }
});

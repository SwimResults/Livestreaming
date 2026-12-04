/*
 * Geometry for lane labels: maps the pool area (four corners as seen by the camera) to the screen.
 *
 * - The area is a unit square (u: left → right, v: top → bottom as the text reads) mapped to the
 *   four corners with a projective transform (homography), so labels get the camera perspective.
 * - An optional radial lens distortion ("fisheye", k) bends the lanes like a wide-angle lens:
 *   corners are given on the distorted camera image, undistorted, mapped, and distorted again.
 * - Every label is drawn flat and placed with a CSS matrix3d that maps it onto its (distorted) quad.
 */

const Geometry = {
    // homography that maps the unit square (0,0) (1,0) (1,1) (0,1) to the quad q = [TL, TR, BR, BL]
    squareToQuad(q) {
        const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
        const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
        const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
        let g = 0, h = 0;
        if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
            const det = dx1 * dy2 - dx2 * dy1;
            if (Math.abs(det) < 1e-12) return null;
            g = (dx3 * dy2 - dx2 * dy3) / det;
            h = (dx1 * dy3 - dx3 * dy1) / det;
        }
        return [
            [x1 - x0 + g * x1, x3 - x0 + h * x3, x0],
            [y1 - y0 + g * y1, y3 - y0 + h * y3, y0],
            [g, h, 1]
        ];
    },

    apply(m, u, v) {
        const w = m[2][0] * u + m[2][1] * v + m[2][2];
        return [(m[0][0] * u + m[0][1] * v + m[0][2]) / w, (m[1][0] * u + m[1][1] * v + m[1][2]) / w];
    },

    // CSS transform that maps an element of size w × h (transform-origin 0 0) onto the quad of m
    toMatrix3d(m, w, h) {
        const n = (x) => Number.isFinite(x) ? x.toFixed(10) : "0";
        return "matrix3d(" + [
            m[0][0] / w, m[1][0] / w, 0, m[2][0] / w,
            m[0][1] / h, m[1][1] / h, 0, m[2][1] / h,
            0, 0, 1, 0,
            m[0][2], m[1][2], 0, m[2][2]
        ].map(n).join(",") + ")";
    }
};

// radial lens distortion around the image centre; k < 0 = barrel (fisheye), k > 0 = pincushion
class Lens {
    constructor(k, width, height) {
        this.k = k;
        this.cx = width / 2;
        this.cy = height / 2;
        this.r2 = this.cx * this.cx + this.cy * this.cy;
    }

    distort([x, y]) {
        const dx = x - this.cx, dy = y - this.cy;
        const s = 1 + this.k * (dx * dx + dy * dy) / this.r2;
        return [this.cx + dx * s, this.cy + dy * s];
    }

    undistort([x, y]) {
        if (!this.k) return [x, y];
        let ux = x, uy = y;
        for (let i = 0; i < 25; i++) {
            const dx = ux - this.cx, dy = uy - this.cy;
            const s = 1 + this.k * (dx * dx + dy * dy) / this.r2;
            ux = this.cx + (x - this.cx) / s;
            uy = this.cy + (y - this.cy) / s;
        }
        return [ux, uy];
    }
}

class LaneMapper {
    // cfg: LaneConfig values, width/height: size of the stage in px
    constructor(cfg, numOfLanes, width, height) {
        this.cfg = cfg;
        this.n = numOfLanes;
        this.lens = new Lens(cfg.fisheye, width, height);
        const c = cfg.corners;
        const px = [0, 1, 2, 3].map(i => [c[2 * i] / 100 * width, c[2 * i + 1] / 100 * height]);
        this.m = Geometry.squareToQuad(px.map(p => this.lens.undistort(p)));
    }

    valid() {
        return !!this.m;
    }

    point(u, v) {
        return this.lens.distort(Geometry.apply(this.m, u, v));
    }

    // slot 0 = top row (rows) or left column (cols)
    slotOf(index) {
        return this.cfg.laneOrder === "reverse" ? this.n - 1 - index : index;
    }

    // label rectangle in area coordinates for the lane with the given index (0 = first lane)
    labelRect(index) {
        const slot = this.slotOf(index);
        const h = this.cfg.labelHeight / 100;
        const a0 = (slot + (1 - h) / 2) / this.n, a1 = (slot + (1 + h) / 2) / this.n;
        const b0 = this.cfg.labelStart / 100, b1 = this.cfg.labelEnd / 100;
        return this.cfg.laneAxis === "cols"
            ? {u0: a0, u1: a1, v0: b0, v1: b1}
            : {u0: b0, u1: b1, v0: a0, v1: a1};
    }

    quad(r) {
        return [this.point(r.u0, r.v0), this.point(r.u1, r.v0), this.point(r.u1, r.v1), this.point(r.u0, r.v1)];
    }

    // flat size of a label (px) so that its proportions match the real size on the water
    labelSize(flatHeight) {
        const along = (this.cfg.labelEnd - this.cfg.labelStart) / 100 * this.cfg.areaLength;
        const across = this.cfg.labelHeight / 100 * this.cfg.laneWidth;
        const ratio = this.cfg.laneAxis === "cols" ? across / along : along / across;
        const width = Math.min(Math.max(flatHeight * ratio, flatHeight), flatHeight * 20);
        return {width: Math.round(width), height: flatHeight};
    }

    labelTransform(index, w, h) {
        const m = Geometry.squareToQuad(this.quad(this.labelRect(index)));
        return m ? Geometry.toMatrix3d(m, w, h) : "scale(0)";
    }
}

class LaneConfig {
    static STORAGE_KEY = "sr-lanes-config";

    static DEFAULTS = {
        corners: [12, 45, 62, 45, 76, 92, 2, 92], // TL, TR, BR, BL in % of the stage
        fisheye: 0,                                // lens distortion k (-0.5 … 0.5)
        labelStart: 8,                             // label start along the lane in % of the area
        labelEnd: 58,                              // label end along the lane in % of the area
        labelHeight: 70,                           // label height in % of the lane width
        areaLength: 25,                            // length of the marked area along the lanes (m)
        laneWidth: 2.5,                            // lane width (m)
        laneAxis: "rows",                          // rows: lanes stacked (side camera), cols: side by side (end camera)
        laneOrder: "normal",                       // normal: first lane at top/left, reverse: at bottom/right
        marker: "logo"                             // logo (fallback flag), logo_only, flag, none
    };

    // config key → query param
    static PARAMS = {
        corners: "corners",
        fisheye: "fisheye",
        labelStart: "label_start",
        labelEnd: "label_end",
        labelHeight: "label_height",
        areaLength: "area_length",
        laneWidth: "lane_width",
        laneAxis: "lane_axis",
        laneOrder: "lane_order",
        marker: "marker"
    };

    static parse(key, value) {
        if (value === null || value === undefined || value === "") return undefined;
        const def = LaneConfig.DEFAULTS[key];
        if (Array.isArray(def)) {
            const arr = String(value).split(",").map(Number);
            return arr.length === def.length && arr.every(Number.isFinite) ? arr : undefined;
        }
        if (typeof def === "number") {
            const n = Number(value);
            return Number.isFinite(n) ? n : undefined;
        }
        return String(value);
    }

    static format(key, value) {
        if (Array.isArray(value)) return value.map(v => Math.round(v * 10) / 10).join(",");
        if (typeof value === "number") return String(Math.round(value * 1000) / 1000);
        return value;
    }

    // defaults ← saved in this browser ← query params (query params win)
    static load() {
        const cfg = structuredClone(LaneConfig.DEFAULTS);
        try {
            const saved = JSON.parse(localStorage.getItem(LaneConfig.STORAGE_KEY) || "{}");
            for (const key of Object.keys(cfg)) {
                const v = LaneConfig.parse(key, Array.isArray(saved[key]) ? saved[key].join(",") : saved[key]);
                if (v !== undefined) cfg[key] = v;
            }
        } catch (e) {
            console.warn("could not read saved lane config", e);
        }
        const params = new URLSearchParams(window.location.search);
        for (const [key, param] of Object.entries(LaneConfig.PARAMS)) {
            const v = LaneConfig.parse(key, params.get(param));
            if (v !== undefined) cfg[key] = v;
        }
        return cfg;
    }

    static save(cfg) {
        try {
            localStorage.setItem(LaneConfig.STORAGE_KEY, JSON.stringify(cfg));
        } catch (e) {
            console.warn("could not save lane config", e);
        }
    }

    static writeParams(params, cfg) {
        for (const [key, param] of Object.entries(LaneConfig.PARAMS)) {
            params.set(param, LaneConfig.format(key, cfg[key]));
        }
        return params;
    }
}

// IOC country codes (as stored on teams) → ISO 3166-1 alpha-2 (for flag images)
const IOC_TO_ISO2 = {
    GER: "DE", AUT: "AT", SUI: "CH", LIE: "LI", CZE: "CZ", SVK: "SK", POL: "PL", HUN: "HU", NED: "NL",
    BEL: "BE", LUX: "LU", FRA: "FR", MON: "MC", ITA: "IT", SMR: "SM", ESP: "ES", AND: "AD", POR: "PT",
    GBR: "GB", IRL: "IE", DEN: "DK", NOR: "NO", SWE: "SE", FIN: "FI", ISL: "IS", EST: "EE", LAT: "LV",
    LTU: "LT", UKR: "UA", BLR: "BY", RUS: "RU", SLO: "SI", CRO: "HR", SRB: "RS", BIH: "BA", MNE: "ME",
    MKD: "MK", ALB: "AL", KOS: "XK", GRE: "GR", BUL: "BG", ROU: "RO", MDA: "MD", TUR: "TR", CYP: "CY",
    MLT: "MT", ISR: "IL", GEO: "GE", ARM: "AM", AZE: "AZ", KAZ: "KZ", USA: "US", CAN: "CA", MEX: "MX",
    BRA: "BR", ARG: "AR", CHI: "CL", COL: "CO", AUS: "AU", NZL: "NZ", JPN: "JP", CHN: "CN", KOR: "KR",
    HKG: "HK", TPE: "TW", SGP: "SG", IND: "IN", RSA: "ZA", EGY: "EG", TUN: "TN", MAR: "MA", ALG: "DZ"
};

function flagUrl(iocCode) {
    const iso2 = IOC_TO_ISO2[(iocCode || "").toUpperCase()];
    return iso2 ? "https://flagcdn.com/" + iso2.toLowerCase() + ".svg" : null;
}

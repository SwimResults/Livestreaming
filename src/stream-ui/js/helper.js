class Helper {
    // available designs; "default" uses only the base stylesheets
    static DESIGNS = ["default", "magdeburg", "modern"];

    static getDesign() {
        const design = new URLSearchParams(window.location.search).get('design');
        return Helper.DESIGNS.includes(design) ? design : "default";
    }

    // loads the stylesheets of the design chosen via query param "design" (e.g. design=magdeburg)
    // call it in <head> after the page's own stylesheets so the design overrides them
    static applyDesign(page) {
        const design = Helper.getDesign();
        document.documentElement.classList.add("design-" + design);
        if (design === "default") return;
        for (const file of ["base", page]) {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = "css/designs/" + design + "/" + file + ".css";
            document.head.appendChild(link);
        }
    }

    static durationToSwimTimeString(duration) {
        if (!duration) return "-";
        let d = new Date(Math.floor((duration / 1000) / 1000))
        let minutes = "0" + d.getMinutes()
        let seconds = "0" + d.getSeconds()
        let millis = "0" + Math.floor(d.getMilliseconds() / 10)
        return minutes.substr(-2) + ":" + seconds.substr(-2) + "," + millis.substr(-2)
    }

    static getSettings() {
        const urlParams = new URLSearchParams(window.location.search);
        let refreshTime = Number(urlParams.get('refresh_time'));
        let meeting = urlParams.get('meeting');
        const skipConfig = urlParams.get('skip_config');
        const background = urlParams.get('background');
        const clockOffset = Number(urlParams.get('clock_offset'));
        let firstLane = Number(urlParams.get('first_lane'));
        let numOfLanes = Number(urlParams.get('lanes'));
        let env = urlParams.get('env');
        let place = urlParams.get('place')
        let year = urlParams.get('year');
        // results view: leave out the final time, because the lane labels (lanes.html) show it
        const hideFinal = urlParams.get('hide_final') === "1";

        if (!refreshTime) refreshTime = 1000;
        if (!meeting) meeting = "IESC22";
        if (typeof firstLane != "number") firstLane = 1;
        if (!numOfLanes) numOfLanes = 4;
        if (!env) env = "prod";

        Api.setApiUrls(env);

        return {
            refreshTime: refreshTime,
            meeting: meeting,
            skipConfig: skipConfig,
            firstLane: firstLane,
            numOfLanes: numOfLanes,
            background: background,
            clockOffset: Number(clockOffset),
            env: env,
            place: place,
            year: year,
            hideFinal: hideFinal,
            design: Helper.getDesign()
        };
    }
}

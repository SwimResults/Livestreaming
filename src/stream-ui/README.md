# Stream UI

This folder contains HTML files that provide ui elements and animated lists and information.
The content are equal to the [stream ui of MyIESC](https://github.com/konrad2002/myiesc/tree/master/live/stream/ui) and those views are refactored/rewritten to work with SwimResults API.

## Results

> MyIESC: [Stream UI](https://github.com/konrad2002/myiesc/blob/master/live/stream/ui/times/index.php)

when an athlete is set, a lap time is measured for him or he finishes the race this view shows the athlete and the most recent result/lap time
together with its distance (`lap_meters`, e.g. `50m`; `MZ` for the entry time)

| param | default | meaning |
|---|---|---|
| `hide_final` | | `1`: the time after the final lap (`livetiming_result`) is not shown, only lap times; use it together with the lane labels (`lanes.html`), which show the finish |

## Summary

> MyIESC: [Results UI](https://github.com/konrad2002/myiesc/blob/master/live/stream/ui/summary/index.php)

after a heat finished the summary of all athletes is shown with their result time

## Clock

> MyIESC: *not existing*

displays the current elapsed time of the running heat, format `00:00,0` or `00:00,00`

## Lane labels

> `lanes.html`

TV-style labels lying on the lanes in camera perspective: when a swimmer touches after the final lap
(`livetiming_result`), their lane shows place (gold/silver/bronze/neutral), club logo or country flag and name.
All labels hide when the heat is finished (`finished_at`, same moment the summary appears).

Set up with `lanes.html?calibrate=1&meeting=…&first_lane=…&lanes=…` in a browser window with the scene's aspect
ratio (or in the OBS browser source via "Interact"):

- background: a still of the camera (file, paste with Ctrl/Cmd+V, or `calibrate_bg=<image url>`)
- drag the four yellow corners onto the area (top/bottom as the text should read), the blue square moves all of them;
  arrow keys nudge the selected corner
- `fisheye` bends the lanes for wide-angle lenses (negative = barrel); the grid shows the curved lane lines
- label start/end along the lane, label height (share of the lane width), logo mode, lane orientation and order
- copy the generated link into OBS; settings are also kept in the browser's local storage
- to check the placement in OBS over the real camera without live data, pick a test mode for the link
  ("Animation in Schleife" or "Namen dauerhaft", optionally with the lane grid), then switch to the live link

| param | default | meaning |
|---|---|---|
| `corners` | `12,45,62,45,76,92,2,92` | top-left, top-right, bottom-right, bottom-left in % of the canvas |
| `fisheye` | `0` | radial lens distortion k (-0.5 … 0.5) |
| `label_start` / `label_end` | `8` / `58` | label position along the lane in % of the area |
| `label_height` | `70` | label height in % of the lane width |
| `area_length` / `lane_width` | `25` / `2.5` | real size of the area (m), only for the text proportions |
| `lane_axis` | `rows` | `rows`: lanes stacked (side camera), `cols`: side by side (camera at the end) |
| `lane_order` | `normal` | `normal`: first lane top/left, `reverse`: bottom/right |
| `marker` | `logo` | `logo` (flag as fallback), `logo_only`, `flag`, `none` |
| `test` | | test in OBS without live data: `loop` plays the animation in a loop, `static` shows all labels (`demo=1` = `loop`) |
| `grid` | | `1` with `test` also draws the lane grid and label areas |

Team data (logo, IOC country code) comes from the athlete service (`team/meet/:meeting`, `team/:id`);
flags are loaded from flagcdn.com.

## Designs

All views accept the query param `design` (also selectable in `index.html`):

| value          | description                                                        |
|----------------|--------------------------------------------------------------------|
| *(empty)*      | default SwimResults design                                         |
| `magdeburg`    | dark scoreboard look (red/green, monospaced) based on `images/template_magdeburg.png` |
| `modern`       | clean, flat look in deep blue `#004f80`: rounded, slightly see-through white rows |

A design is a folder `css/designs/<name>/` with a `base.css` and one stylesheet per view (`results.css`, `summary.css`,
`clock.css`, `display.css`, `lanes.css`), loaded on top of the default stylesheets by `Helper.applyDesign()`.
To add a design, create the folder and add its name to `Helper.DESIGNS` and to the dropdown in `index.html`.

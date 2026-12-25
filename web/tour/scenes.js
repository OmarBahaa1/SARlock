// The 60-second tour: case 01 from first look to decision.
// Facts and dates come from web/data/case-01-chokwe/case-01.json.
//
//   view:  what the picture shows (see tour.css, [data-view])
//   face:  Sar's state, see app/presenter.js
//   say:   narration, also shown as captions
//   hold:  quiet time after the narration, in ms
export const CASE_FOLDER = "data/case-01-chokwe/";

export const SCENES = [
  { stage: "Encounter", view: "earth", title: "Radar sees through cloud", face: "alert",
    say: ["NISAR is a radar satellite. It sees the ground through cloud, day or night."], hold: 500 },
  { stage: "Encounter", view: "before", title: "Chókwè, Mozambique", face: "idle",
    say: ["This is a river valley in Mozambique on January 5.", "Bright means a strong echo. Dark means a weak one."], hold: 600 },
  { stage: "Discovery", view: "after", title: "12 days later", face: "alert",
    say: ["Twelve days later, NISAR passed again.", "Part of the valley has gone dark."], hold: 1200 },
  { stage: "Discovery", view: "change", title: "Map the difference", face: "pointing",
    say: ["Compare the two dates, and you get a change map.", "Red was brighter before. Cyan is brighter now."], hold: 900 },
  { stage: "Challenge", view: "change", title: "What happened here?", face: "alert",
    options: ["Earthquake", "Flood", "Wildfire", "Volcanic eruption"],
    say: ["It follows the river and fills flat fields.", "What would you say?"], hold: 3500 },
  { stage: "Explanation", view: "after", title: "It was a flood", face: "celebrating",
    options: ["Earthquake", "Flood", "Wildfire", "Volcanic eruption"], answer: 1,
    say: ["It was a flood.", "Calm water acts like a mirror. It sends the radar away, so it looks dark."], hold: 900 },
  { stage: "Impact", view: "change", title: "Where to look first", face: "pointing",
    say: ["For responders, this map shows where to look first.", "It doesn't measure depth or damage. That takes checks on the ground."], hold: 900 },
  { stage: "Your turn", view: "earth", title: "The next case is yours", face: "idle", end: true,
    say: ["That was one case. The next one is in Kamchatka.", "This time, you solve it."], hold: 0 },
];

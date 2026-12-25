// Landing page: Sar's greeting and the guided tour.
import * as voice from "./voice/voice.js";
import { openTour } from "./tour/tour.js";

const caption = voice.createCaption(document.getElementById("hello"));
voice.mountControls(document.getElementById("hello-voice"));

// The greeting waits for Play, so the page never starts talking by surprise.
function greet() {
  voice.say(["I'm Sar.", "NISAR's radar sees the ground through cloud, day or night.", "I'll show you how to read it."],
    { caption, auto: false });
}
greet();

const start = () => openTour({ onClose: greet });
document.getElementById("tour-btn").addEventListener("click", start);
// A link to index.html#tour opens the tour directly.
if (location.hash === "#tour") start();

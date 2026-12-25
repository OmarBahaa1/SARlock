// Sar's line on the Earth Explorer.
import * as voice from "./voice/voice.js";

const caption = voice.createCaption(document.getElementById("map-says"));
voice.mountControls(document.getElementById("map-voice"));
voice.say(["Two places. Each one changed between two radar passes.", "Pick a case and find out why."], { caption });

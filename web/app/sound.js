/** Play an interface sound, if the audio script loaded. */
export function sfx(name) {
  if (window.AudioManager) window.AudioManager.play(name);
}

/** Play an interface sound, if the audio script loaded. */
export function sfx(name) {
  if (window.AudioManager) window.AudioManager.play(name);
}

/** A short tap on phones that support it. Off with reduced motion. */
export function haptic(pattern) {
  if (navigator.vibrate && !matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(pattern);
}

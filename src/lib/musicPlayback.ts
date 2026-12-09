/**
 * The one way to start the shop's sound from a click.
 *
 * Browsers only allow audible playback inside a real tap or click, and the tap
 * that matters most is the Shop button on the home page. That button can call
 * `startMusicNow()` on the way to /shop, so the song is already going when the
 * shop page appears instead of starting somewhere later.
 *
 * MusicPlayer registers the function; nothing else touches the audio element.
 */

type Starter = () => void

let starter: Starter | null = null

export function registerMusicStarter(fn: Starter | null) {
  starter = fn
}

/** Must run inside a pointer or click handler to count as a user gesture. */
export function startMusicNow() {
  starter?.()
}

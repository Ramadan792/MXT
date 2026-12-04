import { useEffect, useRef, useState } from 'react'

/**
 * The shop's music.
 *
 * One track, looped, with a mute button that remembers the choice. Browsers do
 * not allow sound until the visitor has touched the page, so the track starts
 * on their first click or key press instead of trying to autoplay on load.
 *
 * Drop the song at `public/music/mxt-theme.mp3` (or change TRACK_SRC). If the
 * file is not there the button never appears — a missing track is silent, not a
 * broken control.
 */
const TRACK_SRC = '/music/mxt-theme.mp3'
const VOLUME = 0.35
const STORAGE_KEY = 'mxt.sound'

function wantedByDefault(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export default function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [available, setAvailable] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [wanted, setWanted] = useState(wantedByDefault)

  // Play (or stop) whenever the choice changes, and pick the track up on the
  // visitor's first interaction if the browser blocked the early attempt.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !available) return

    audio.volume = VOLUME

    if (!wanted) {
      audio.pause()
      setPlaying(false)
      return
    }

    const start = () => {
      void audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false))
    }

    start()

    const onGesture = () => start()
    window.addEventListener('pointerdown', onGesture)
    window.addEventListener('keydown', onGesture)
    window.addEventListener('touchstart', onGesture)

    return () => {
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('keydown', onGesture)
      window.removeEventListener('touchstart', onGesture)
    }
  }, [wanted, available])

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, wanted ? 'on' : 'off')
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }, [wanted])

  function toggle() {
    const next = !wanted
    setWanted(next)

    const audio = audioRef.current
    if (!audio) return

    if (next) {
      void audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false))
    } else {
      audio.pause()
      setPlaying(false)
    }
  }

  return (
    <>
      <audio
        ref={audioRef}
        src={TRACK_SRC}
        loop
        preload="auto"
        onLoadedMetadata={() => setLoaded(true)}
        onError={() => {
          setAvailable(false)
          setPlaying(false)
        }}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />

      {available && loaded && (
        <button
          type="button"
          onClick={toggle}
          aria-pressed={wanted}
          aria-label={wanted ? 'Mute the music' : 'Play the music'}
          title={wanted ? 'Mute' : 'Sound on'}
          className="fixed bottom-4 left-4 z-[45] flex h-10 w-10 items-center justify-center rounded-full border border-mxt-white/20 bg-mxt-black/80 text-mxt-white/70 backdrop-blur transition-colors hover:border-mxt-white/50 hover:text-mxt-white"
        >
          {playing ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 9.5h3.2L12 6v12L7.2 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path d="M15.4 9.2a4 4 0 0 1 0 5.6M17.8 7a7 7 0 0 1 0 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 9.5h3.2L12 6v12L7.2 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path d="m16 9.5 5 5M21 9.5l-5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          )}
        </button>
      )}
    </>
  )
}

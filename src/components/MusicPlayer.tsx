import { useCallback, useEffect, useRef, useState } from 'react'
import { registerMusicStarter } from '../lib/musicPlayback'

/**
 * The shop's music.
 *
 * A small playlist of tracks, played in order and looped, with a mute button
 * that remembers the choice. Browsers block audible autoplay, so the first
 * track only starts after the visitor touches or clicks the page. Waiting for
 * that gesture also keeps the 3 MB files off the first page load, which is what
 * made the song slow and choppy on a phone.
 *
 * Drop songs into `public/music/` and list them in TRACK_NAMES (or change the
 * list). If none of the files are there the button never appears — a missing
 * track is silent, not a broken control.
 */
const TRACK_NAMES = [
  'Scottyolorin-GLACIER-GIRL-feat-DaveTheOracle-Kobilou.mp3',
  'Super Power [FHTIkJJeGfY].mp3',
  'Zaylevelten-Guap-Up.mp3',
]
const TRACKS = TRACK_NAMES.map((name) => `/music/${encodeURIComponent(name)}`)

const VOLUME = 0.35
const STORAGE_KEY = 'mxt.sound.v3'

function wantedByDefault(): boolean {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY)
    return v !== 'off'
  } catch {
    return true
  }
}

export default function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const errorCountRef = useRef(0)
  const [available, setAvailable] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [wanted, setWanted] = useState(wantedByDefault)
  const [current, setCurrent] = useState(0)

  // Keep the stored choice in sync with the wanted flag.
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, wanted ? 'on' : 'off')
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }, [wanted])

  // Play (or stop) whenever the choice or track changes. The first play waits
  // for a real interaction, because an unmuted autoplay would be blocked.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !available) return

    audio.volume = VOLUME

    if (!wanted) {
      audio.pause()
      setPlaying(false)
      return
    }

    let cancelled = false

    const start = async () => {
      if (cancelled) return
      try {
        await audio.play()
        if (!cancelled) setPlaying(true)
      } catch {
        if (!cancelled) setPlaying(false)
      }
    }

    // If the browser already allows playback (for example after the visitor
    // used the sound button before), start now. Otherwise the first gesture
    // below starts it.
    if (!audio.paused) {
      setPlaying(true)
    } else if (navigator.userActivation?.hasBeenActive) {
      void start()
    }

    // Not `once`: if the browser still blocks the first try (low power mode,
    // a slow download), the next tap gets another attempt.
    const begin = () => {
      if (cancelled) return
      audio.muted = false
      if (audio.paused) void start()
    }
    window.addEventListener('pointerdown', begin)
    window.addEventListener('keydown', begin)
    window.addEventListener('touchstart', begin)

    return () => {
      cancelled = true
      window.removeEventListener('pointerdown', begin)
      window.removeEventListener('keydown', begin)
      window.removeEventListener('touchstart', begin)
    }
  }, [wanted, available, current])

  /** Start (or resume) the sound and remember that it is wanted. */
  const startSound = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    setWanted(true)
    audio.muted = false
    void audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false))
  }, [])

  // Let the Shop button ask for sound directly, inside its own tap.
  useEffect(() => {
    registerMusicStarter(startSound)
    return () => registerMusicStarter(null)
  }, [startSound])

  // Once the first screen has painted, buffer the first track in the
  // background so a tap starts the song at once instead of waiting on the
  // network. The page images get the connection first.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const audio = audioRef.current
      if (!audio || !audio.paused || audio.preload === 'auto') return
      audio.preload = 'auto'
      audio.load()
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [])

  function toggle() {
    const audio = audioRef.current
    if (!audio) return

    if (audio.paused) {
      startSound()
    } else {
      setWanted(false)
      audio.pause()
      setPlaying(false)
    }
  }

  function advance() {
    setCurrent((i) => (i + 1) % TRACKS.length)
  }

  return (
    <>
      <audio
        ref={audioRef}
        src={TRACKS[current]}
        preload="metadata"
        playsInline
        onLoadedMetadata={() => {
          errorCountRef.current = 0
          setLoaded(true)
        }}
        onEnded={advance}
        onError={() => {
          errorCountRef.current += 1
          if (errorCountRef.current >= TRACKS.length) {
            setAvailable(false)
            setPlaying(false)
          } else {
            advance()
          }
        }}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />

      {available && loaded && (
        <div className="fixed bottom-4 left-4 z-[45] flex items-center gap-2">
          <button
            type="button"
            onClick={toggle}
            aria-pressed={playing}
            aria-label={playing ? 'Mute the music' : 'Play the music'}
            title={playing ? 'Mute' : 'Sound on'}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-mxt-white/20 bg-mxt-black/80 text-mxt-white/70 backdrop-blur transition-colors hover:border-mxt-white/50 hover:text-mxt-white"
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

        <button
          type="button"
          onClick={advance}
          aria-label="Next track"
          title="Next track"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-mxt-white/20 bg-mxt-black/80 text-mxt-white/70 backdrop-blur transition-colors hover:border-mxt-white/50 hover:text-mxt-white"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 6.5v11l9-5.5-9-5.5Z" fill="currentColor" />
            <path d="M19 6v12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      )}
    </>
  )
}

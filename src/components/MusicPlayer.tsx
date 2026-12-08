import { useEffect, useRef, useState } from 'react'

/**
 * The shop's music.
 *
 * A small playlist of tracks, played in order and looped, with a mute button
 * that remembers the choice. Browsers do not allow sound until the visitor has
 * touched the page, so playback starts on their first click or key press
 * instead of trying to autoplay on load.
 *
 * Drop songs into `public/music/` and list them in TRACKS (or change the
 * list). If none of the files are there the button never appears — a missing
 * track is silent, not a broken control.
 */
const TRACK_NAMES = [
  'Scottyolorin-GLACIER-GIRL-feat-DaveTheOracle-Kobilou.mp3',
  'Scottyolorin_-_ROCKSTAR_RANGE_ROVER-9jastarsmusic.com.ng.mp3',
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

  // Play (or stop) whenever the choice or track changes, and pick the track up
  // on the visitor's first interaction if the browser blocked the early attempt.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !available) return

    audio.volume = VOLUME

    if (!wanted) {
      audio.pause()
      setPlaying(false)
      return
    }

    const start = async () => {
      audio.volume = VOLUME
      try {
        await audio.play()
        setPlaying(true)
      } catch {
        // Browsers block audible autoplay until a gesture; fall back to a
        // muted start so the track is at least rolling, then unmute.
        audio.muted = true
        try {
          await audio.play()
          audio.muted = false
          setPlaying(true)
        } catch {
          setPlaying(false)
        }
      }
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
  }, [wanted, available, current])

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

  function advance() {
    setCurrent((i) => (i + 1) % TRACKS.length)
  }

  return (
    <>
      <audio
        ref={audioRef}
        src={TRACKS[current]}
        preload="auto"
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
            aria-pressed={wanted}
            aria-label={wanted ? 'Mute the music' : 'Play the music'}
            title={wanted ? 'Mute' : 'Sound on'}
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
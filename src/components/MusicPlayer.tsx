import { useEffect, useRef, useState } from 'react'

/**
 * The shop's music.
 *
 * A small playlist of tracks, played in order and looped, with a mute button
 * that remembers the choice. Browsers block audible autoplay, so playback
 * starts muted on load and becomes audible on the visitor's first interaction.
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

  // Keep the stored choice in sync with the wanted flag.
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, wanted ? 'on' : 'off')
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }, [wanted])

  // Play (or stop) whenever the choice or track changes. Start muted so the
  // browser allows autoplay on load; unmute happens on the first interaction.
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
    audio.muted = true

    const start = async () => {
      audio.volume = VOLUME
      audio.muted = true
      try {
        await audio.play()
        if (cancelled) return
        setPlaying(true)
      } catch {
        if (cancelled) return
        setPlaying(false)
      }
    }

    start()

    // Unmute on the first real interaction with the page.
    const unmute = () => {
      if (cancelled || !wanted) return
      audio.muted = false
      void audio.play().then(() => setPlaying(true)).catch(() => {})
    }
    window.addEventListener('pointerdown', unmute, { once: true })
    window.addEventListener('keydown', unmute, { once: true })
    window.addEventListener('touchstart', unmute, { once: true })

    return () => {
      cancelled = true
      window.removeEventListener('pointerdown', unmute)
      window.removeEventListener('keydown', unmute)
      window.removeEventListener('touchstart', unmute)
    }
  }, [wanted, available, current])

  function toggle() {
    const audio = audioRef.current
    if (!audio) return

    if (audio.paused) {
      setWanted(true)
      audio.muted = false
      void audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false))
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
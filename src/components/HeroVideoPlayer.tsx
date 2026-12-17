import { useEffect, useRef, useState } from 'react';
import { Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';

export function HeroVideoPlayer() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      video.pause();
      setIsPlaying(false);
    } else {
      video.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleSeek = (value: number) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    video.currentTime = (value / 100) * duration;
    setProgress(value);
  };

  const toggleFullscreen = () => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (container.requestFullscreen) {
      container.requestFullscreen().catch(() => {});
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#161618]"
    >
      <div className="relative aspect-video w-full bg-[#161618]">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          src="/assets/aistudio/Untitled_design_9cff7406.mp4"
          poster="/assets/aistudio/WhatsApp_Image_2026-12-17_at_8.03.02_PM_641f6dae.jpeg"
          autoPlay
          muted={isMuted}
          loop
          playsInline
          preload="metadata"
          aria-label="FoodGen Personal AI Chef promotional product film"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.duration) {
              setProgress((v.currentTime / v.duration) * 100);
            }
          }}
        />
      </div>

      {/* Accessible playback bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#2E2E32] bg-[#161618] px-4 py-3 text-[#F7F6F3]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#3A3A40] bg-[#222226] px-4 py-2 fg-text-body font-medium text-[#F7F6F3] transition-all duration-150 hover:border-[#D48B28] active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D48B28] whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#3A3A40] bg-[#222226] px-4 py-2 fg-text-body font-medium text-[#F7F6F3] transition-all duration-150 hover:border-[#D48B28] active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D48B28] whitespace-nowrap shrink-0"
          >
            {isMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
            <span>{isMuted ? 'Unmute' : 'Sound On'}</span>
          </button>
        </div>

        <div className="flex min-w-[180px] flex-1 items-center gap-3">
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={progress}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Seek video timeline"
            className="h-2 w-full cursor-pointer accent-[#D48B28]"
          />
          <span className="font-mono-tabular fg-text-body text-[#DCD8CE] whitespace-nowrap shrink-0">
            {formatTime((progress / 100) * duration)} / {formatTime(duration)}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="Toggle fullscreen video"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#3A3A40] bg-[#222226] px-4 py-2 fg-text-body font-medium text-[#F7F6F3] transition-all duration-150 hover:border-[#D48B28] active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D48B28] whitespace-nowrap shrink-0"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          <span>Fullscreen</span>
        </button>
      </div>
    </div>
  );
}

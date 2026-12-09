import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AudioLines } from 'lucide-react';

interface StaticWaveformProps {
  buffer: AudioBuffer | null;
  currentTime: number;
  duration?: number;
  isPlaying?: boolean;
  theme?: 'dark' | 'light';
  onSeek?: (time: number) => void;
}

const StaticWaveform: React.FC<StaticWaveformProps> = ({
  buffer,
  currentTime,
  duration = 0,
  isPlaying = false,
  theme = 'dark',
  onSeek,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const effectiveDuration = duration || buffer?.duration || 0;

  const formatTime = (time: number): string => {
    const safeTime = Math.max(0, time);
    const min = Math.floor(safeTime / 60);
    const sec = Math.floor(safeTime % 60);
    const tenths = Math.floor((safeTime % 1) * 10);
    return `${min}:${sec.toString().padStart(2, '0')}.${tenths}`;
  };

  const seekFromPointer = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!containerRef.current || !effectiveDuration || !onSeek) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
      const targetTime = (x / rect.width) * effectiveDuration;
      onSeek(targetTime);
    },
    [effectiveDuration, onSeek]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!effectiveDuration || !onSeek || !containerRef.current) return;
    setIsDragging(true);
    containerRef.current.setPointerCapture(e.pointerId);
    seekFromPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current || !effectiveDuration) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percent = x / rect.width;
    setHoverX(x);
    setHoverTime(percent * effectiveDuration);

    if (isDragging && onSeek) {
      seekFromPointer(e);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging && containerRef.current) {
      try {
        containerRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
      setIsDragging(false);
    }
  };

  const handlePointerLeave = () => {
    if (!isDragging) {
      setHoverTime(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!effectiveDuration || !onSeek) return;
    const step = Math.max(0.5, effectiveDuration * 0.05);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(effectiveDuration, currentTime + step));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - step));
    }
  };

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current || !buffer) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = containerRef.current.clientWidth || 640;
    const height = containerRef.current.clientHeight || 136;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const styles = getComputedStyle(containerRef.current);
    const unplayedColor = styles.getPropertyValue('--wave-unplayed').trim() || 'rgba(148, 163, 184, 0.25)';
    const playedStart = styles.getPropertyValue('--wave-played-start').trim() || '#60a5fa';
    const playedEnd = styles.getPropertyValue('--wave-played-end').trim() || '#2563eb';

    const rawData = buffer.getChannelData(0);
    const horizontalPadding = 12;
    const drawableWidth = Math.max(100, width - horizontalPadding * 2);
    const barsCount = Math.min(120, Math.max(48, Math.floor(drawableWidth / 5)));
    const step = Math.max(1, Math.ceil(rawData.length / barsCount));
    const midY = height / 2 - 6;

    const progressPercentage = effectiveDuration > 0 ? currentTime / effectiveDuration : 0;
    const activeBarIndex = Math.floor(progressPercentage * barsCount);
    const slotWidth = drawableWidth / barsCount;
    const barWidth = Math.max(2, slotWidth * 0.58);

    for (let i = 0; i < barsCount; i++) {
      let min = 1.0;
      let max = -1.0;

      for (let j = 0; j < step; j++) {
        const index = i * step + j;
        if (index < rawData.length) {
          const datum = rawData[index];
          if (datum < min) min = datum;
          if (datum > max) max = datum;
        }
      }

      const x = horizontalPadding + i * slotWidth;
      const magnitude = Math.max(0.08, max - min);
      const dynamicMult = isPlaying && Math.abs(i - activeBarIndex) <= 2 ? 1.08 : 1.0;
      const barHeight = Math.min(height * 0.62, magnitude * (height * 0.34) * dynamicMult);
      const y = midY - barHeight / 2;

      if (i <= activeBarIndex) {
        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        gradient.addColorStop(0, playedStart);
        gradient.addColorStop(1, playedEnd);
        ctx.fillStyle = gradient;
      } else {
        ctx.fillStyle = unplayedColor;
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 2);
      ctx.fill();
    }

    ctx.restore();
  }, [buffer, currentTime, effectiveDuration, isPlaying, theme]);

  const progressPercent = effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0;

  return (
    <div
      ref={containerRef}
      role={buffer ? 'slider' : undefined}
      tabIndex={buffer ? 0 : undefined}
      aria-label={buffer ? 'Audio playback position' : undefined}
      aria-valuemin={buffer ? 0 : undefined}
      aria-valuemax={buffer ? Math.round(effectiveDuration) : undefined}
      aria-valuenow={buffer ? Math.round(currentTime) : undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      style={{ backgroundColor: 'var(--wave-bg)' }}
      className={`relative w-full h-36 rounded-xl border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        buffer ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      {!buffer && (
        <div className="flex flex-col items-center gap-2 text-[var(--text-muted)] text-xs">
          <AudioLines className="w-6 h-6 opacity-50" />
          <span>No audio generated yet</span>
        </div>
      )}

      <canvas
        ref={canvasRef}
        className={`w-full h-full absolute inset-0 ${
          buffer ? 'opacity-100' : 'opacity-0'
        } transition-opacity duration-200 pointer-events-none`}
      />

      {buffer && (
        <>
          <div
            className="absolute top-0 bottom-6 w-0.5 bg-[var(--accent)] pointer-events-none"
            style={{ left: `${progressPercent}%` }}
          >
            <div className="absolute top-2 -left-1 w-2.5 h-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--bg-surface)]" />
          </div>

          {hoverTime !== null && (
            <div
              className="absolute top-0 bottom-6 w-px bg-[var(--text-muted)]/40 pointer-events-none"
              style={{ left: `${hoverX}px` }}
            >
              <div className="absolute top-2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[10px] font-mono tabular-nums text-[var(--text-primary)] shadow-sm">
                {formatTime(hoverTime)}
              </div>
            </div>
          )}

          <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] font-mono tabular-nums pointer-events-none">
            <span className="text-[var(--accent)] font-medium">{formatTime(currentTime)}</span>
            <span className="text-[var(--text-muted)]">{formatTime(effectiveDuration)}</span>
          </div>
        </>
      )}
    </div>
  );
};

export default StaticWaveform;

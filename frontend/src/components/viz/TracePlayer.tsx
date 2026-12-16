/* frontend/src/components/viz/TracePlayer.tsx */
import type { CSSProperties } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import type { PlaybackSpeed } from '@/store/useAppStore';

export interface TracePlayerProps {
  step: number;
  total: number;
  playing: boolean;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onReplay: () => void;
  speed: PlaybackSpeed;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onSeek: (step: number) => void;
}

const SPEEDS: PlaybackSpeed[] = [0.5, 1, 2, 4];

/** 播放控制条：播放 / 暂停、上一步 / 下一步、重播、速度、可拖动进度条。 */
export function TracePlayer({
  step,
  total,
  playing,
  onToggle,
  onPrev,
  onNext,
  onReplay,
  speed,
  onSpeedChange,
  onSeek,
}: TracePlayerProps) {
  const progress = total > 0 ? (step / total) * 100 : 0;

  return (
    <div className="flex flex-col gap-3 rounded-card border border-line bg-white/[0.02] p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          size="icon"
          variant="primary"
          onClick={onToggle}
          aria-label={playing ? '暂停' : '播放'}
        >
          {playing ? (
            <Pause className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Play className="h-4 w-4" strokeWidth={1.75} />
          )}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={onPrev}
          disabled={step <= 0}
          aria-label="上一步"
        >
          <SkipBack className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={onNext}
          disabled={step >= total}
          aria-label="下一步"
        >
          <SkipForward className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <Button size="icon" variant="ghost" onClick={onReplay} aria-label="重播">
          <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
        </Button>

        <div className="ml-auto flex items-center gap-2">
          <Segmented
            size="sm"
            className="w-[176px]"
            idPrefix="trace-speed"
            ariaLabel="播放速度"
            value={String(speed)}
            onChange={(value) => onSpeedChange(Number(value) as PlaybackSpeed)}
            options={SPEEDS.map((item) => ({ value: String(item), label: `${item}×` }))}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="range"
          className="pr-range"
          min={0}
          max={total}
          step={1}
          value={step}
          aria-label="播放进度"
          style={{ '--range-progress': `${progress}%` } as CSSProperties}
          onChange={(event) => onSeek(Number(event.target.value))}
        />
        <span className="num w-20 shrink-0 text-right text-caption text-text2">
          {step} / {total}
        </span>
      </div>
    </div>
  );
}

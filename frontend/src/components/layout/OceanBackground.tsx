/* frontend/src/components/layout/OceanBackground.tsx */
import type { CSSProperties } from 'react';
import { wavePath } from '@/lib/wave';

/**
 * 氛围背景：深海军蓝径向渐变 + 海图网格 + 稀疏等深线 + 远处的航标灯 + 底部三层缓慢流动的波浪。
 * 全部是纯 CSS / SVG，不依赖图片；系统开启"减少动态效果"时全部静止。
 */

const WAVE_WIDTH = 2880;
const WAVE_HEIGHT = 320;

const WAVES = [
  { duration: '30s', baseline: 110, amplitude: 26, fill: 'rgb(var(--sky-rgb) / 0.07)' },
  { duration: '24s', baseline: 150, amplitude: 34, fill: 'rgb(var(--teal-rgb) / 0.06)' },
  { duration: '18s', baseline: 196, amplitude: 22, fill: 'rgb(var(--accent-rgb) / 0.06)' },
];

/** 远处的航标灯：用固定的伪随机分布，避免每次渲染位置都变。 */
const LIGHTS = Array.from({ length: 28 }, (_, index) => ({
  x: (index * 37 + 11) % 100,
  y: (index * 53 + 7) % 58,
  size: 1.5 + ((index * 7) % 3) * 0.6,
  delay: (index * 0.37) % 6,
  duration: 5 + ((index * 3) % 6),
  tone: index % 5 === 0 ? 'accent' : index % 3 === 0 ? 'teal' : 'sky',
}));

export function OceanBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-bg0">
      {/* 底色：左上透出青色光晕，右下透出橙色光晕 */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: [
            'radial-gradient(90% 70% at 8% 0%, rgb(var(--teal-rgb) / 0.13) 0%, transparent 60%)',
            'radial-gradient(80% 70% at 100% 100%, rgb(var(--accent-rgb) / 0.12) 0%, transparent 60%)',
            'radial-gradient(60% 50% at 50% 0%, rgb(var(--sky-rgb) / 0.06) 0%, transparent 70%)',
            'linear-gradient(160deg, var(--bg-0) 0%, var(--bg-1) 100%)',
          ].join(','),
        }}
      />

      {/* 海图网格：40px 间距的 1px 线 */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* 等深线 */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.04]"
        viewBox="0 0 1600 900"
        preserveAspectRatio="none"
        fill="none"
        stroke="#fff"
        strokeWidth={1}
      >
        <path d="M-100 210C180 130 420 270 700 190S1240 110 1520 210 2080 300 2500 200" />
        <path d="M-100 430C240 360 520 490 820 400S1400 310 1760 420 2300 520 2700 430" />
        <path d="M-100 660C240 590 600 710 900 620S1500 530 1900 640 2400 720 2800 640" />
      </svg>

      {/* 远处的航标灯：缓慢明灭、轻微漂移 */}
      {LIGHTS.map((light, index) => (
        <span
          key={index}
          className="beacon-light absolute rounded-full"
          style={
            {
              left: `${light.x}%`,
              top: `${light.y}%`,
              width: light.size,
              height: light.size,
              background: `rgb(var(--${light.tone}-rgb) / 0.75)`,
              boxShadow: `0 0 ${light.size * 4}px rgb(var(--${light.tone}-rgb) / 0.6)`,
              animationDelay: `${light.delay}s`,
              animationDuration: `${light.duration}s`,
            } as CSSProperties
          }
        />
      ))}

      {/* 暗角：把视线收向中间 */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(120% 110% at 50% 45%, transparent 55%, rgb(0 0 0 / 0.38) 100%)',
        }}
      />

      {/* 底部波浪：整条轨道宽 200%，向左平移半个周期后与自身重合 */}
      <div className="absolute inset-x-0 bottom-0 h-[42vh]">
        {WAVES.map((wave) => (
          <svg
            key={wave.duration}
            className="wave-track absolute bottom-0 left-0 h-full w-[200%]"
            style={{ '--wave-duration': wave.duration } as CSSProperties}
            viewBox={`0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`}
            preserveAspectRatio="none"
          >
            <path
              d={wavePath(WAVE_WIDTH, WAVE_HEIGHT, 2, wave.baseline, wave.amplitude)}
              fill={wave.fill}
            />
          </svg>
        ))}
      </div>
    </div>
  );
}

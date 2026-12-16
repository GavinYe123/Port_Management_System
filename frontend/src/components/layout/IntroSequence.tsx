/* frontend/src/components/layout/IntroSequence.tsx */
/*
 * 入场动画：打开页面时播放一次（约 2.9 秒，点击 / Esc / 回车 / 空格可跳过）。
 * 主题是"夜幕下的集装箱码头"：海平面亮起 → 锚点落下 → 四个集装箱吊装到位 → 扫描线掠过 →
 * PortRank 字标逐字升起 → 进度条走完 → 画面像集装箱门一样向两侧拉开，露出应用。
 *
 * 系统开启"减少动态效果"时不播放；地址栏带 ?intro=0 也不播放；点侧栏 Logo 可以重播。
 */
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { wavePath } from '@/lib/wave';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/useAppStore';

const TOTAL_MS = 2050; // 内容播完后开始拉门
const LEAVE_MS = 850; // 拉门动画结束后卸载
const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_DOOR: [number, number, number, number] = [0.76, 0, 0.24, 1];

const LETTERS = 'PortRank'.split('');

const CONTAINERS = [
  {
    label: '01',
    className: 'border-accent/60 bg-accent/20 shadow-[0_0_26px_-8px_rgb(var(--accent-rgb)/0.9)]',
  },
  {
    label: '02',
    className: 'border-teal/60 bg-teal/20 shadow-[0_0_26px_-8px_rgb(var(--teal-rgb)/0.9)]',
  },
  {
    label: '03',
    className: 'border-sky/60 bg-sky/20 shadow-[0_0_26px_-8px_rgb(var(--sky-rgb)/0.9)]',
  },
  {
    label: '04',
    className: 'border-silver/50 bg-silver/15 shadow-[0_0_26px_-8px_rgb(var(--silver-rgb)/0.7)]',
  },
] as const;

/** 一屏完整的舞台内容：左右两扇门各渲染一份，通过偏移拼成整幅画面。 */
function IntroStage() {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-bg0">
      {/* 背景：光晕 + 海图网格 */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: [
            'radial-gradient(60% 55% at 50% 42%, rgb(var(--teal-rgb) / 0.16) 0%, transparent 70%)',
            'radial-gradient(50% 50% at 80% 90%, rgb(var(--accent-rgb) / 0.14) 0%, transparent 70%)',
            'radial-gradient(50% 50% at 15% 85%, rgb(var(--sky-rgb) / 0.1) 0%, transparent 70%)',
            'linear-gradient(180deg, var(--bg-0) 0%, var(--bg-1) 100%)',
          ].join(','),
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />

      {/* 中心舞台 */}
      <div className="relative z-10 flex flex-col items-center">
        {/* 码头：锚点 + 集装箱 + 海平面 */}
        <div className="relative h-[168px] w-[340px]">
          <motion.div
            className="absolute left-1/2 top-0 flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-2xl border border-accent/45 bg-accent/12 text-accent shadow-[0_0_40px_-8px_rgb(var(--accent-rgb)/0.8)]"
            initial={{ opacity: 0, scale: 0.5, y: -40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.25 }}
          >
            <svg
              viewBox="0 0 32 32"
              fill="none"
              className="h-8 w-8"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path
                d="M16 6v20M9 12h14M7 20c1.5 3.5 5 5.5 9 5.5s7.5-2 9-5.5"
                pathLength={1}
                className="intro-draw"
              />
              <motion.circle
                cx="16"
                cy="6"
                r="2"
                className="text-teal"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 16, delay: 0.95 }}
              />
            </svg>
          </motion.div>

          {/* 吊装集装箱 */}
          <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 gap-2">
            {CONTAINERS.map((container, index) => (
              <motion.div
                key={container.label}
                className={cn(
                  'container-wall relative h-[40px] w-[58px] rounded-[7px] border',
                  container.className,
                )}
                initial={{ y: -110, opacity: 0, rotate: -9 }}
                animate={{ y: 0, opacity: 1, rotate: 0 }}
                transition={{
                  type: 'spring',
                  stiffness: 320,
                  damping: 20,
                  delay: 0.7 + index * 0.1,
                }}
              >
                <span className="num absolute bottom-1 right-1.5 text-[9px] text-white/60">
                  {container.label}
                </span>
              </motion.div>
            ))}
          </div>

          {/* 扫描线 */}
          <motion.div
            className="pointer-events-none absolute bottom-0 left-0 h-[44px] w-16 bg-gradient-to-r from-transparent via-teal/35 to-transparent"
            initial={{ x: -80, opacity: 0 }}
            animate={{ x: 340, opacity: [0, 1, 1, 0] }}
            transition={{ duration: 0.65, delay: 1.3, ease: 'easeInOut' }}
          />

          {/* 海平面 */}
          <motion.div
            className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-teal/70 to-transparent"
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 1 }}
            transition={{ duration: 0.9, delay: 0.1, ease: EASE_OUT }}
          />
        </div>

        {/* 字标 */}
        <h1 className="mt-9 flex text-[56px] font-semibold leading-none tracking-tight sm:text-[78px]">
          {LETTERS.map((letter, index) => (
            <motion.span
              key={`${letter}-${index}`}
              className={cn('inline-block', index >= 4 ? 'text-gradient-accent' : 'text-gradient')}
              initial={{ y: 48, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.5, delay: 1.0 + index * 0.045, ease: EASE_OUT }}
            >
              {letter}
            </motion.span>
          ))}
        </h1>

        <motion.p
          className="mt-4 text-[13px] tracking-[0.42em] text-text2 sm:text-[15px]"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 1.45, ease: EASE_OUT }}
        >
          港口货物吞吐量统计与排名
        </motion.p>

        {/* 进度 */}
        <div className="mt-9 w-60">
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-teal via-sky to-accent"
              initial={{ width: '0%' }}
              animate={{ width: '100%' }}
              transition={{ duration: 0.7, delay: 1.3, ease: 'easeInOut' }}
            />
          </div>
          <div className="relative mt-3 h-4">
            <motion.p
              className="num absolute inset-x-0 text-center text-[11px] tracking-[0.24em] text-text3"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 1, 0] }}
              transition={{ duration: 0.65, delay: 1.3, times: [0, 0.15, 0.85, 1] }}
            >
              正在装载顺序表
            </motion.p>
            <motion.p
              className="num absolute inset-x-0 text-center text-[11px] tracking-[0.24em] text-teal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.15, delay: 1.95 }}
            >
              准备就绪
            </motion.p>
          </div>
        </div>
      </div>

      {/* 底部波浪 */}
      <svg
        className="wave-track absolute bottom-0 left-0 h-[30%] w-[200%]"
        style={{ '--wave-duration': '18s' } as React.CSSProperties}
        viewBox="0 0 2880 320"
        preserveAspectRatio="none"
      >
        <path d={wavePath(2880, 320, 2, 150, 30)} fill="rgb(var(--sky-rgb) / 0.08)" />
        <path d={wavePath(2880, 320, 2, 200, 24)} fill="rgb(var(--teal-rgb) / 0.07)" />
      </svg>

      <motion.p
        className="absolute bottom-6 right-8 text-[11px] tracking-[0.2em] text-text3"
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.85 }}
        transition={{ duration: 0.4, delay: 1.0 }}
      >
        点击任意处跳过
      </motion.p>
    </div>
  );
}

export function IntroSequence() {
  const open = useAppStore((state) => state.introOpen);
  const closeIntro = useAppStore((state) => state.closeIntro);
  const reduced = useReducedMotion();

  // 用状态机驱动"挂载 → 拉门 → 卸载"，不依赖 AnimatePresence（它的退场在这里不会卸载节点）
  const [mounted, setMounted] = useState(() => open && reduced !== true);
  const [leaving, setLeaving] = useState(false);
  const [cycle, setCycle] = useState(0); // 每次开播 +1，用来重播舞台里的动画
  const mountedRef = useRef(mounted);

  useEffect(() => {
    if (reduced === true) {
      mountedRef.current = false;
      setMounted(false);
      setLeaving(false);
      return;
    }
    if (open) {
      mountedRef.current = true;
      setMounted(true);
      setLeaving(false);
      setCycle((value) => value + 1);
      return;
    }
    if (!mountedRef.current) return;
    setLeaving(true);
    const timer = window.setTimeout(() => {
      mountedRef.current = false;
      setMounted(false);
      setLeaving(false);
    }, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [open, reduced]);

  // 播放期间：到点自动拉门、锁定滚动、按键跳过
  useEffect(() => {
    if (!open || reduced === true) return;
    const timer = window.setTimeout(closeIntro, TOTAL_MS);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') closeIntro();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, reduced, closeIntro]);

  if (!mounted) return null;

  return (
    <>
      {/* 左门 */}
      <motion.div
        key={`intro-left-${cycle}`}
        aria-hidden
        onClick={closeIntro}
        className={cn(
          'fixed inset-y-0 left-0 z-[80] w-1/2 overflow-hidden',
          leaving ? 'pointer-events-none' : 'cursor-pointer',
        )}
        initial={false}
        animate={{ x: leaving ? '-102%' : '0%' }}
        transition={{ duration: 0.8, ease: EASE_DOOR }}
      >
        <div className="absolute left-0 top-0 h-full w-[200%]">
          <IntroStage />
        </div>
      </motion.div>

      {/* 右门 */}
      <motion.div
        key={`intro-right-${cycle}`}
        aria-hidden
        onClick={closeIntro}
        className={cn(
          'fixed inset-y-0 right-0 z-[80] w-1/2 overflow-hidden',
          leaving ? 'pointer-events-none' : 'cursor-pointer',
        )}
        initial={false}
        animate={{ x: leaving ? '102%' : '0%' }}
        transition={{ duration: 0.8, ease: EASE_DOOR, delay: 0.03 }}
      >
        <div className="absolute -left-full top-0 h-full w-[200%]">
          <IntroStage />
        </div>
      </motion.div>

      {/* 门缝的光：只在拉门前的一瞬间亮起 */}
      <motion.div
        key={`intro-seam-${cycle}`}
        aria-hidden
        className="pointer-events-none fixed inset-y-0 left-1/2 z-[81] w-10 -translate-x-1/2 bg-gradient-to-r from-transparent via-teal/15 to-transparent"
        initial={{ opacity: 0 }}
        animate={{ opacity: leaving ? 0 : [0, 0, 1] }}
        transition={
          leaving ? { duration: 0.25 } : { duration: 2.05, times: [0, 0.8, 1], ease: 'easeOut' }
        }
      >
        <div className="mx-auto h-full w-px bg-gradient-to-b from-transparent via-teal to-transparent" />
      </motion.div>
    </>
  );
}

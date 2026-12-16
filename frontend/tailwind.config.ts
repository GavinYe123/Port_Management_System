/* frontend/tailwind.config.ts */
import type { Config } from 'tailwindcss';

/**
 * 颜色全部指向 tokens.css 里的 CSS 变量，这里只负责把变量接到 Tailwind 的类名上。
 * 需要透明度修饰符的颜色使用 `rgb(var(--x-rgb) / <alpha-value>)` 写法。
 */
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg0: 'rgb(var(--bg-0-rgb) / <alpha-value>)',
        bg1: 'rgb(var(--bg-1-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / 0.035)',
        'surface-hover': 'rgb(var(--surface-rgb) / 0.06)',
        line: 'rgb(var(--border-rgb) / 0.1)',
        'line-strong': 'rgb(var(--border-rgb) / 0.22)',
        text1: 'rgb(var(--text-1-rgb) / <alpha-value>)',
        text2: 'rgb(var(--text-2-rgb) / <alpha-value>)',
        text3: 'rgb(var(--text-3-rgb) / <alpha-value>)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        teal: 'rgb(var(--teal-rgb) / <alpha-value>)',
        sky: 'rgb(var(--sky-rgb) / <alpha-value>)',
        danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        gold: 'rgb(var(--gold-rgb) / <alpha-value>)',
        silver: 'rgb(var(--silver-rgb) / <alpha-value>)',
        bronze: 'rgb(var(--bronze-rgb) / <alpha-value>)',
      },
      fontFamily: {
        sans: [
          'Inter',
          '"Noto Sans SC"',
          'system-ui',
          '-apple-system',
          '"PingFang SC"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        'page-title': ['28px', { lineHeight: '1.25', fontWeight: '600', letterSpacing: '-0.01em' }],
        'card-title': ['15px', { lineHeight: '1.4', fontWeight: '600' }],
        body: ['14px', { lineHeight: '1.6' }],
        caption: ['12px', { lineHeight: '1.5', letterSpacing: '0.02em' }],
      },
      borderRadius: {
        card: '16px',
        control: '10px',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        'accent-glow':
          '0 0 0 1px rgb(var(--accent-rgb) / 0.45), 0 0 28px -6px rgb(var(--accent-rgb) / 0.5)',
        'teal-glow':
          '0 0 0 1px rgb(var(--teal-rgb) / 0.35), 0 0 32px -8px rgb(var(--teal-rgb) / 0.45)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        breathe: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.85)' },
        },
        ripple: {
          '0%': { transform: 'scale(0.6)', opacity: '0.7' },
          '100%': { transform: 'scale(1.9)', opacity: '0' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        breathe: 'breathe 2.4s ease-in-out infinite',
        ripple: 'ripple 900ms ease-out forwards',
      },
    },
  },
  plugins: [],
};

export default config;

import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'var(--line)',
        input: 'var(--line)',
        ring: 'rgba(156,200,255,.6)',
        background: 'var(--bg)',
        foreground: 'var(--ink)',
        primary: { DEFAULT: 'var(--ink)', foreground: 'var(--bg)' },
        secondary: { DEFAULT: 'var(--surface)', foreground: 'var(--ink)' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        muted: { DEFAULT: 'var(--surface)', foreground: 'var(--ink-3)' },
        accent: { DEFAULT: 'var(--cyan)', foreground: '#09090c' },
        card: { DEFAULT: 'var(--surface)', foreground: 'var(--ink)' },
        popover: { DEFAULT: 'var(--surface-2)', foreground: 'var(--ink)' },
        success: { DEFAULT: 'hsl(var(--success))', foreground: 'hsl(var(--success-foreground))' },
        warning: { DEFAULT: 'hsl(var(--warning))', foreground: 'hsl(var(--warning-foreground))' },
        cyan: 'var(--cyan)',
        gold: 'var(--gold)',
        ink2: 'var(--ink-2)',
        ink3: 'var(--ink-3)',
        ink4: 'var(--ink-4)',
        warm: 'var(--gold)',
        line2: 'var(--line2)',
        lineHi: 'var(--line-hi)',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 1px)',
        sm: 'calc(var(--radius) - 2px)',
      },
      fontFamily: {
        sans: ['Instrument Sans', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'monospace'],
        ar: ['Noto Kufi Arabic', 'Instrument Sans', 'sans-serif'],
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(3px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'slide-in': { from: { opacity: '0', transform: 'translateX(10px)' }, to: { opacity: '1', transform: 'translateX(0)' } },
        pulse: {
          '0%,100%': { boxShadow: '0 0 0 0 rgba(156,200,255,.35)' },
          '50%': { boxShadow: '0 0 0 4px rgba(156,200,255,0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.22s ease-out',
        'slide-in': 'slide-in 0.2s ease-out',
        pulse: 'pulse 2.4s infinite',
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;

import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],

  // ✅ Class-based dark mode — toggle by adding/removing
  // "dark" class on <html> or any parent element.
  // Usage: document.documentElement.classList.toggle('dark')
  darkMode: 'class',

  theme: {
    extend: {
      fontFamily: {
        // ✅ References the CSS variable injected by next/font in layout.tsx
        sans: ['var(--font-geist-sans)', 'Arial', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'monospace'],
      },
      colors: {
        blue: {
          50:  '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',   // PRIMARY
          700: '#1d4ed8',
          800: '#1e40af',   // DARK
          900: '#1e3a8a',
        },
      },
      boxShadow: {
        'blue-sm': '0 2px 12px rgba(37,99,235,0.25)',
        'blue-md': '0 4px 20px rgba(37,99,235,0.35)',
        'blue-lg': '0 8px 30px rgba(37,99,235,0.45)',
        'card':    '0 4px 6px rgba(0,0,0,0.04), 0 20px 60px rgba(37,99,235,0.08)',
        'float':   '0 8px 30px rgba(0,0,0,0.08)',
      },
      animation: {
        'drift-1':        'drift1 12s ease-in-out infinite alternate',
        'drift-2':        'drift2 15s ease-in-out infinite alternate-reverse',
        'drift-3':        'drift3 10s ease-in-out infinite alternate',
        'float-bob':      'floatBob 4s ease-in-out infinite',
        'float-bob-slow': 'floatBob 4s ease-in-out 2s infinite',
        'fade-up':        'fadeUp 0.6s ease both',
        'pulse-dot':      'pulseDot 2s ease infinite',
      },
      keyframes: {
        drift1: {
          from: { transform: 'translate(0,0) scale(1)' },
          to:   { transform: 'translate(30px,20px) scale(1.05)' },
        },
        drift2: {
          from: { transform: 'translate(0,0) scale(1)' },
          to:   { transform: 'translate(-20px,30px) scale(1.03)' },
        },
        drift3: {
          from: { transform: 'translate(0,0) scale(1)' },
          to:   { transform: 'translate(15px,-15px) scale(1.04)' },
        },
        floatBob: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%':     { transform: 'translateY(-8px)' },
        },
        fadeUp: {
          from: { opacity: '0', transform: 'translateY(20px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        pulseDot: {
          '0%,100%': { opacity: '1', transform: 'scale(1)' },
          '50%':     { opacity: '0.5', transform: 'scale(0.85)' },
        },
      },
    },
  },
  plugins: [],
}

export default config
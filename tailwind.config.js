const c = (v) => `rgb(var(--${v}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'),
        surface: c('surface'),
        elevated: c('elevated'),
        border: c('border'),
        primary: { DEFAULT: c('primary'), hover: c('primary-hover'), fg: c('primary-fg') },
        success: c('success'),
        warning: c('warning'),
        danger: c('danger'),
        info: c('info'),
        violet: c('violet'),
        fg: c('fg'),
        muted: c('muted'),
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { DEFAULT: '8px', lg: '10px', xl: '12px' },
      fontSize: { '2xs': ['10.5px', '14px'], xs: ['11.5px', '16px'], sm: ['12.5px', '18px'] },
    },
  },
  plugins: [],
}

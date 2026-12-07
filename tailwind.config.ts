import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains)', 'ui-monospace', 'monospace'],
        handwriting: ['var(--font-caveat)', 'cursive'],
      },
      colors: {
        paper: {
          cream: '#fdfcf8',
          line: '#bfd7ea',
          margin: '#ef8a8a',
        },
        ink: {
          gel: '#18181b',
          ballpoint: '#1e3a5f',
        },
      },
    },
  },
  plugins: [],
};

export default config;

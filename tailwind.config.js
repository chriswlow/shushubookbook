/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ['Literata', '"Noto Serif TC"', 'Georgia', 'serif'],
        sans: ['"Atkinson Hyperlegible Next"', '"PingFang TC"', '"Microsoft JhengHei"', '"Noto Sans TC"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: { DEFAULT: '#14213d', hover: '#2a3d6b' },
        soft: '#4a5770',    // secondary text, 6:1 or better on every background here
        edge: '#76839a',    // outlines of controls
        line: '#cbd3df',    // dividers
        ground: '#eaeff5',  // page
        tint: '#f4f7fa',    // forms inside a panel
        selected: '#dce5f1',
        marker: '#ffe14d',  // search matches only
        danger: '#a3211b',
        success: '#17633b',
      },
    },
  },
  plugins: [],
}

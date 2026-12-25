/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Shippori Mincho"', '"Hiragino Mincho ProN"', '"Yu Mincho"', 'serif'],
        sans: ['"Noto Sans JP"', '"Yu Gothic UI"', '"Hiragino Sans"', '"Meiryo"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

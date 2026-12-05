/* Gestor de Estudo · Tailwind pré-compilado (substitui o CDN, que travava a página a cada redesenho).
   Depois de mudar classes no index.html, gere de novo:
   npx tailwindcss@3.4.17 -c tailwind.config.js -i tailwind.entrada.css -o tailwind.css --minify */
const neutro = { 50: '#F7F8FB', 100: '#EEF1F7', 200: '#DDE1EA', 300: '#C2C8D6', 400: '#98A0B3', 500: '#6F7789', 600: '#4A5164', 700: '#2A3040', 800: '#161A26', 900: '#0B0E16', 950: '#05060B' };
const azul = { 50: '#EEF4FF', 100: '#DCE7FF', 200: '#BCD2FF', 300: '#93B4FF', 400: '#6B96FF', 500: '#3D7BFF', 600: '#2B63E8', 700: '#214FC2', 800: '#1D4199', 900: '#1C3877', 950: '#0F1C42' };
const vermelho = { 50: '#FFF0F2', 100: '#FFDDE1', 200: '#FFBEC6', 300: '#FF94A0', 400: '#FF6B78', 500: '#FF3B4E', 600: '#E5283C', 700: '#C21A2E', 800: '#9C1727', 900: '#7E1626', 950: '#460811' };
const coral = { 50: '#FFF3F1', 100: '#FFE3DE', 200: '#FFC8BF', 300: '#FFA597', 400: '#FF8070', 500: '#F95F4E', 600: '#E0473A', 700: '#B9362C', 800: '#952E27', 900: '#7A2924', 950: '#42110E' };
const familias = 'slate|gray|zinc|neutral|stone|indigo|violet|purple|sky|blue|cyan|teal|emerald|green|rose|red|pink|fuchsia|amber|orange|yellow';
module.exports = {
  darkMode: 'class',
  content: ['./index.html'],
  /* segurança: cores usadas em textos montados pelo JavaScript */
  safelist: [{ pattern: new RegExp('^(bg|text|border)-(' + familias + ')-(50|100|200|300|400|500|600|700|800|900|950)$'), variants: ['dark', 'hover'] }],
  /* "md" = computador/tablet. Celular deitado (tela baixa e touch) continua com o layout de celular. */
  theme: { screens: { sm: '640px', md: { raw: '(min-width: 768px) and (hover: hover), (min-width: 768px) and (pointer: fine), (min-width: 768px) and (min-height: 561px)' }, lg: '1024px', xl: '1280px', '2xl': '1536px' },
    extend: { colors: { slate: neutro, gray: neutro, zinc: neutro, neutral: neutro, stone: neutro,
    indigo: azul, violet: azul, purple: azul, sky: azul, blue: azul, cyan: azul, teal: azul, emerald: azul, green: azul,
    rose: vermelho, red: vermelho, pink: vermelho, fuchsia: vermelho, amber: coral, orange: coral, yellow: coral } } }
};

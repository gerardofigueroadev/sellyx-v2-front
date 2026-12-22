import plugin from 'tailwindcss/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [
    // Variante `m:` = celular en la WEB. Solo aplica si <html> tiene la clase
    // `web` (main.tsx la pone cuando NO corre en Tauri) y la pantalla es < 768px (solo screen: nunca
    // afecta la impresión de tickets).
    // La app de escritorio (Tauri) nunca recibe estos estilos, aunque se achique
    // la ventana: su layout queda exactamente como antes.
    plugin(({ addVariant }) => {
      addVariant('m', '@media screen and (max-width: 767px) { .web & }');
    }),
  ],
}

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
        sans: ['"Inter"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', '"Inter"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        canvas: '#F7F8FA',
        surface: '#FFFFFF',
        subtle: '#F9FAFB',
        hairline: '#EAECF0',
        'border-strong': '#D0D5DD',
        ink: {
          DEFAULT: '#101828',
          secondary: '#344054',
          muted: '#667085',
          subtle: '#98A2B3',
        },
        brand: {
          50: '#ECFDF3',
          100: '#D1FADF',
          500: '#12B76A',
          600: '#059669',
          700: '#047857',
          900: '#064E3B',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04)',
        dropdown: '0 12px 24px -4px rgba(16, 24, 40, 0.08), 0 4px 8px -2px rgba(16, 24, 40, 0.03)',
        modal: '0 20px 24px -4px rgba(16, 24, 40, 0.08), 0 8px 8px -4px rgba(16, 24, 40, 0.03)',
      }
    },
  },
  plugins: [],
};

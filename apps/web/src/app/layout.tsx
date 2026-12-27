import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import './globals.css';
import DashboardShell from '../components/DashboardShell';
import { ThemeProvider } from '../components/ThemeProvider';

export const metadata = {
  title: 'HatLock | Device Financing & Fleet Management',
  description: 'Manage financed devices, payment schedules, and remote access controls.'
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('hatlock_theme')||'alabaster';var v=['alabaster','paper','obsidian','midnight','forest'];if(v.indexOf(t)===-1)t='alabaster';document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=(t==='alabaster'||t==='paper')?'light':'dark';}catch(e){document.documentElement.dataset.theme='alabaster';}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="alabaster" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#F7F8FA] text-[#101828] antialiased selection:bg-emerald-500/20 selection:text-emerald-700">
        <ThemeProvider>
          <DashboardShell>{children}</DashboardShell>
        </ThemeProvider>
      </body>
    </html>
  );
}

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

export const metadata = {
  title: 'HatLock | Device Financing & Fleet Management',
  description: 'Manage financed devices, payment schedules, and remote access controls.'
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F8FA] text-[#101828] antialiased selection:bg-emerald-100 selection:text-emerald-900">
        <DashboardShell>{children}</DashboardShell>
      </body>
    </html>
  );
}

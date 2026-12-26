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
import { ShieldCheck } from '../components/SolarIcons';

export const metadata = {
  title: 'HatLock Customer Portal | Your Device Financing Account',
  description: 'View your agreements, make payments, check device status and download receipts.'
};

export default function CustomerPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-navy-950 text-slate-100 antialiased">
        <header className="border-b border-slate-800/80 bg-navy-900/95 backdrop-blur-md sticky top-0 z-20">
          <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-semibold text-sm text-white tracking-tight">HatLock</div>
                <div className="text-[11px] text-slate-400 leading-none">Customer Portal</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 text-xs text-slate-400">
              <span className="hidden sm:block">Need help?</span>
              <a href="tel:+255800000000" className="text-slate-200 font-medium hover:text-emerald-400 transition-colors tabular-nums">
                +255 800 000 000
              </a>
            </div>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-6 py-8">{children}</main>

        <footer className="border-t border-slate-800/60 mt-16 py-8 text-center text-xs text-slate-500">
          HatLock by Luxeenet — Device Financing &amp; Customer Support
        </footer>
      </body>
    </html>
  );
}

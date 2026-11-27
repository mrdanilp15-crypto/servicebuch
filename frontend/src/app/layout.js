import './globals.css';
import { AuthProvider } from '../components/AuthProvider';
import BottomNav from '../components/BottomNav';
import TopNav from '../components/TopNav';

export const metadata = {
  title: 'Digitales Servicebuch',
  description: 'Digitales Servicebuch fürs Auto - Fahrzeuge, Services, Erinnerungen.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Servicebuch',
  },
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1c1917',
};

export default function RootLayout({ children }) {
  return (
    <html lang="de">
      <body>
        <AuthProvider>
          <TopNav />
          <main className="min-h-screen pb-28 lg:pb-10">
            <div className="mx-auto w-full lg:max-w-[1400px]">{children}</div>
          </main>
          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}

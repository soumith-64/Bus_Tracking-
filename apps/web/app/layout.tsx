import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { BusDataProvider } from '@/lib/busDataContext';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Smart College Bus Tracking — Team Winter Warriors',
  description:
    'Live college bus status, route map, stop ETAs, and instant delay updates for students, parents, drivers, and the transport office.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Bus Tracking',
  },
};

export const viewport: Viewport = {
  themeColor: '#1F2328',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-warm-grey text-charcoal antialiased dark:bg-asphalt-deep dark:text-road-white">
        <BusDataProvider>{children}</BusDataProvider>
      </body>
    </html>
  );
}

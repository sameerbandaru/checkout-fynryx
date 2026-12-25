import type { Metadata, Viewport } from 'next';
import { Fraunces, IBM_Plex_Sans, IBM_Plex_Mono, Noto_Sans_Telugu, Noto_Sans_Devanagari } from 'next/font/google';
import './globals.css';
import { I18nProvider } from '@/lib/i18n';

const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  display: 'swap',
  axes: ['opsz', 'SOFT'],
});

const plex = IBM_Plex_Sans({
  variable: '--font-plex',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  variable: '--font-plex-mono',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
});

const notoTelugu = Noto_Sans_Telugu({
  variable: '--font-noto-telugu',
  subsets: ['telugu'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: '--font-noto-devanagari',
  subsets: ['devanagari'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CHECKOUT by Fynryx — Know what it costs to leave before you move in',
  description:
    'Compare two PG offers using the listing, the operator’s voice note and the written agreement. See what leaving early really costs, what is unresolved, and the one question that decides it.',
  applicationName: 'CHECKOUT',
  authors: [{ name: 'Fynryx' }],
  openGraph: {
    title: 'CHECKOUT by Fynryx',
    description: 'Know what it costs to leave before you move in.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#eef1ec',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plex.variable} ${plexMono.variable} ${notoTelugu.variable} ${notoDevanagari.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}

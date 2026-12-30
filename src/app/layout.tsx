import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import '@/styles/globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { StoreProvider } from '@/context/StoreContext';
import { CartProvider } from '@/context/CartContext';
import { ToastProvider } from '@/context/ToastContext';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { CartDrawer } from '@/components/storefront/CartDrawer';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  // metadataBase makes every relative OG/canonical URL resolve to the live site.
  // Set NEXT_PUBLIC_SITE_URL in Vercel to your real domain once you have one.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: {
    default: 'Desi Kirana | Har Ghar Ki Dukaan',
    // Child pages set only their own name; this appends the brand.
    template: '%s | Desi Kirana',
  },
  description:
    'Your daily groceries delivered! Quality products, best prices, fast service — fresh produce, atta, rice, soaps, toothpaste, dairy & household essentials.',
  applicationName: 'Desi Kirana',
  keywords: [
    'grocery delivery',
    'fresh produce',
    'organic vegetables',
    'online supermarket',
    'local grocery store',
    'same-day grocery delivery',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'Desi Kirana',
    title: 'Desi Kirana | Har Ghar Ki Dukaan',
    description:
      'Your daily groceries delivered! Quality products, best prices, fast service.',
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Desi Kirana',
    description: 'Har Ghar Ki Dukaan — Daily groceries delivered fast.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large' },
  },
  formatDetection: { telephone: true, address: false, email: false },
};

export const viewport = {
  themeColor: '#174D24',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen flex flex-col font-sans bg-[#FAF7F0] text-slate-900 pb-16 md:pb-0">
        <AuthProvider>
          <StoreProvider>
            <CartProvider>
              <ToastProvider>
                {/* Main Customer Header */}
                <Header />

                {/* Main Content Area */}
                <main className="flex-1">{children}</main>

                {/* Cart Slide-Over Drawer */}
                <CartDrawer />

                {/* Storefront Footer */}
                <Footer />

                {/* Mobile Bottom Navigation */}
                <MobileBottomNav />
              </ToastProvider>
            </CartProvider>
          </StoreProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

import './globals.css';
import { DM_Mono, Manrope } from 'next/font/google';
import Header from '@/components/header';

const manrope = Manrope({ subsets: ['latin'], display: 'swap', variable: '--font-manrope' });
const dmMono = DM_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-dm-mono', weight: ['400', '500'] });

export const metadata = {
  title: 'Digital Heroes — Custom Print Studio',
  description: 'Configure, design, proof and order custom print products.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${manrope.variable} ${dmMono.variable}`}>
        <Header />
        {children}
        <footer className="site-footer">
          <div className="brand-mark">dh.</div>
          <span>Digital Heroes · Custom Print Studio</span>
          <span>Built for makers, events &amp; brands</span>
        </footer>
      </body>
    </html>
  );
}

import './globals.css';
import type { Metadata } from 'next';
import GoogleAnalytics from '@/lib/googleAnalytics'
import { Toaster } from "@/components/ui/sonner"
import { ThemeProvider } from '@/components/theme-provider';
import { NetworkProvider } from '@/lib/network-provider';
import { CookieConsent } from '@/components/cookie-consent';
import { MySocialAuthBroadcastListener } from '@/components/providers/mysocial-auth-broadcast-listener';
import { RecoverySaltGate } from '@/components/providers/recovery-salt-gate';
import { SecureAccountPrompt } from '@/components/account/secure-account-prompt';
import ThemeFavicon from '@/components/theme-favicon';

export const metadata: Metadata = {
  title: 'SofiSwap — Native and Social Markets on MySocial',
  description: 'Trade native assets and profile or post Social Proof Tokens on MySocial.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans" suppressHydrationWarning>
        <NetworkProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="dark"
            enableSystem
            disableTransitionOnChange={false}
          >
            <MySocialAuthBroadcastListener />
            <RecoverySaltGate />
            <SecureAccountPrompt />
            {children}
            <Toaster />
            <CookieConsent />
            <ThemeFavicon />
          </ThemeProvider>
        </NetworkProvider>
        <GoogleAnalytics />
      </body>
    </html>
  );
}

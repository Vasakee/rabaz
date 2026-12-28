import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "rabaz — Autonomous Financial Agents, Milestone Escrow & Global Payments on Stellar",
  description:
    "rabaz: Programmable money for people, businesses, and autonomous AI agents. Put idle funds to work, convert African FX when rates are favourable, lock milestone contracts, and settle in 5 seconds on Stellar Protocol 30.",
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('rabaz_theme');
    if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.dataset.theme = 'dark';
    } else {
      document.documentElement.dataset.theme = 'light';
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

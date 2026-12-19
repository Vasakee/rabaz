import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "rabaz — Voice-to-Pay, Atomic Splits, Smart Escrow & AI Agent Rails on Stellar",
  description:
    "rabaz.xyz: Programmable money for people, businesses, and AI agents. Say it, split it, lock it in escrow, and settle in 5 seconds on Stellar Protocol 30.",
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
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

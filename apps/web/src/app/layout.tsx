import type { Metadata } from "next";
import { JetBrains_Mono, Public_Sans } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = { title: "WP Dashboard", description: "SEO, AEO, and GEO fixes pushed to WordPress." };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${publicSans.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-dvh antialiased">
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            classNames: {
              toast: "!rounded-md !border !border-rule !bg-surface !text-ink !shadow-none !font-sans",
              description: "!text-muted",
            },
          }}
        />
      </body>
    </html>
  );
}

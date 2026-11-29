import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { Providers } from "../components/providers";
import { ThemeToggle } from "../components/theme-toggle";
import { common } from "../content/common";
import "./globals.css";

const onest = localFont({ src: "../styles/fonts/Onest.ttf", weight: "100 900", display: "swap" });

export const metadata: Metadata = { title: common.title };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className={onest.className}>
        <Providers>
          <header className="site-header">
            <div className="header-inner"><span>{common.title}</span><ThemeToggle /></div>
          </header>
          <main className="main-content">{children}</main>
        </Providers>
      </body>
    </html>
  );
}

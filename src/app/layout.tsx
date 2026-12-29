import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Providers } from "./providers";
import { GlobalModalContainer } from "@/components/GlobalModalContainer";
import { HeaderAuthBar } from "@/components/HeaderAuthBar";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "반품 관리 시스템",
  description: "반품 관리 시스템",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body className={`antialiased ${inter.variable} min-h-screen bg-[#f4f6f8]`}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <Providers>
            <GlobalModalContainer>
              <div className="flex min-h-screen flex-col">
              <header className="sticky top-0 z-50 w-full bg-[#16324f]">
                <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
                  <a className="flex min-w-0 items-center gap-2 text-white" href="/">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white/10" aria-hidden>
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Z" />
                        <path d="M12 12v8M4 8.5l8 3.5 8-3.5" />
                      </svg>
                    </span>
                    <span className="truncate text-lg font-semibold tracking-tight">반품 관리 시스템</span>
                  </a>
                  <HeaderAuthBar />
                </div>
              </header>
              <main className="flex-1">
                <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
                  {children}
                </div>
              </main>
              <footer className="py-4">
                <div className="mx-auto max-w-[1400px] px-4 sm:px-6">
                  <p className="text-center text-sm text-slate-400">
                    © 2025 반품 관리 시스템. All rights reserved.
                  </p>
                </div>
              </footer>
            </div>
            </GlobalModalContainer>
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}

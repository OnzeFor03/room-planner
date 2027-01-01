import type { Metadata } from "next";
import { Manrope, Noto_Serif } from "next/font/google";
import "./globals.css";

const sans = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-sans",
});

const serif = Noto_Serif({
  subsets: ["latin", "cyrillic"],
  weight: "600",
  variable: "--font-serif",
});

export const metadata: Metadata = {
  title: "Өрөөний төлөвлөгч",
  description: "Баярмагнай, Уяа хоёрын өрөө, тавилгын төлөвлөгч",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="mn">
      <body className={`${sans.variable} ${serif.variable}`}>{children}</body>
    </html>
  );
}

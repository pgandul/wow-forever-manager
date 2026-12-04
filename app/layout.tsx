import type { Metadata } from "next";
import { Marcellus, Open_Sans } from "next/font/google";
import "./globals.css";

const marcellus = Marcellus({ subsets: ["latin"], weight: "400", variable: "--font-title" });
const openSans = Open_Sans({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Armería WoW Forever",
  description: "Visualiza el equipo de tu personaje de World of Warcraft: Forever",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${marcellus.variable} ${openSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import { Manrope, Geist_Mono } from "next/font/google";
import "./globals.css";
import ThemePicker from "./ThemePicker";
import AudioMonitor from "./AudioMonitor";

const geist = Manrope({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "HelixForge — AI Tone Generator for Line 6 Helix",
  description: "Describe your tone or upload an audio clip. HelixForge generates a complete Helix preset using AI.",
};

const themeInit = `try{var t=localStorage.getItem("hf-theme");if(t&&t!=="navy")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        {children}
        <ThemePicker />
        <AudioMonitor />
      </body>
    </html>
  );
}

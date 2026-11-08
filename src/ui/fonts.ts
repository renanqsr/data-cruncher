import { Fraunces, JetBrains_Mono, Source_Sans_3 } from "next/font/google";

// next/font baixa as fontes no build e as serve pelo próprio site (CSP com font-src 'self').
export const fraunces = Fraunces({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

export const sourceSans = Source_Sans_3({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600", "700"],
  variable: "--font-source-sans",
  display: "swap",
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const fontVariables = `${fraunces.variable} ${sourceSans.variable} ${jetbrainsMono.variable}`;

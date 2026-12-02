import type { Metadata } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import { Nav } from "./nav";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: { default: "Documentação | EntryFace", template: "%s | EntryFace Docs" },
  description:
    "Documentação do EntryFace, cancela de estacionamento de condomínio com liberação por reconhecimento facial",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <a href="#conteudo" className="skip-link">
          Pular para o conteúdo
        </a>
        <div className="shell">
          <aside className="sidebar">
            <Link href="/" className="brand">
              EntryFace <span>docs</span>
            </Link>
            <Nav />
          </aside>
          <main id="conteudo" className="prose">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}

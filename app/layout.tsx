import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "job-pilot",
  description:
    "A job-search agent that searches, reads postings, scores fit and only shows jobs with verified links.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}

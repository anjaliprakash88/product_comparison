import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ComparePro — Product & Supplier Offer Comparison",
  description:
    "Procurement workspace for filtering supplier offers, comparing technical specifications side by side, and exporting Excel/PDF reports.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ComparePro — Product Comparison",
  description:
    "Product master, technical specifications, certificates and side-by-side product comparison.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full bg-ivory text-ink">{children}</body>
    </html>
  );
}

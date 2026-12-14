import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "記帳 App",
  description: "個人收支記帳、帳戶與預算管理，也支援多人分帳。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";
import { ConnectionProvider } from "@/components/connection-provider";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "LitterLove · 健康仪表盘",
  description:
    "查看日常健康趋势、设备状态与睡眠记录，连接和调试 LitterLove 服务。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <a href="#main-content" className="skip-link">
          跳转到主要内容
        </a>
        <ConnectionProvider>
          <AppShell>{children}</AppShell>
        </ConnectionProvider>
      </body>
    </html>
  );
}

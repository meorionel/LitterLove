"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Heart,
  LayoutDashboard,
  PlugZap,
  Settings2,
  ShieldCheck,
  Smartphone,
  Radio,
} from "lucide-react";
import { useConnection } from "./connection-provider";
import { ConnectionForm } from "./connection-form";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/", label: "健康概览", icon: LayoutDashboard },
  { href: "/collectors", label: "采集设备", icon: Radio },
  { href: "/api-docs", label: "API 接口", icon: BookOpen },
  { href: "/settings", label: "连接设置", icon: Settings2 },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Heart className="size-5" strokeWidth={2.25} />
      </span>
      <span className="text-lg font-semibold tracking-tight">
        LitterLove<span className="text-primary">.</span>
      </span>
    </div>
  );
}

function Onboarding() {
  return (
    <div className="setup-page">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-7">
        <Brand />
        <span className="text-xs text-muted-foreground">
          让每一份关心，都有迹可循
        </span>
      </header>
      <main
        id="main-content"
        className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-12 px-6 py-8 lg:grid-cols-[1fr_1.05fr] lg:gap-20 lg:py-16"
      >
        <div className="space-y-8">
          <div>
            <span className="eyebrow">
              <span className="size-1.5 rounded-full bg-primary" />
              你的日常，安心相伴
            </span>
            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              关心，从连接开始<span className="text-primary">。</span>
            </h1>
            <p className="mt-5 max-w-sm text-base leading-7 text-muted-foreground">
              把手环与手机的日常数据汇聚在一起。心率、活动、睡眠，每一刻都看得见。
            </p>
          </div>
          <div className="space-y-5">
            {[
              {
                icon: Activity,
                title: "日常状态，实时掌握",
                text: "自动更新健康趋势与设备状态。",
              },
              {
                icon: ShieldCheck,
                title: "自己的数据，自己连接",
                text: "使用服务端 API Key 访问你的记录。",
              },
              {
                icon: PlugZap,
                title: "接口调试，触手可及",
                text: "查看接口说明，直接发送查询请求。",
              },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-white">
                  <Icon className="size-4 text-primary" />
                </div>
                <div>
                  <h2 className="text-sm font-medium">{title}</h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {text}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="flex items-center gap-2 border-t pt-5 text-xs text-muted-foreground">
            <Smartphone className="size-4" />
            准备好服务地址与 API Key，即可查看全部数据。
          </p>
        </div>
        <section className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          <span className="eyebrow text-muted-foreground">首次连接 · 01</span>
          <h2 className="mt-3 text-xl font-semibold">连接你的服务</h2>
          <p className="mt-2 mb-7 text-sm text-muted-foreground">
            填写连接信息，验证成功后进入健康概览。
          </p>
          <ConnectionForm />
        </section>
      </main>
      <footer className="py-6 text-center text-xs text-muted-foreground">
        LitterLove Dashboard · 记录日常，传递关心
      </footer>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { connection, hydrated } = useConnection();
  const pathname = usePathname();
  if (!hydrated)
    return (
      <div
        className="mx-auto w-full max-w-6xl space-y-6 p-8"
        aria-label="正在加载配置"
      >
        <Skeleton className="h-12 w-48" />
        <Skeleton className="h-32" />
        <Skeleton className="h-80" />
      </div>
    );
  if (!connection) return <Onboarding />;
  const current =
    navigation.find((item) => item.href === pathname) ?? navigation[0];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" aria-label="LitterLove 首页" className="px-2">
          <Brand />
        </Link>
        <div className="mt-10 mb-3 px-3 text-[11px] font-medium tracking-widest text-muted-foreground">
          我的空间
        </div>
        <nav aria-label="主导航" className="space-y-1">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn("nav-item", pathname === href && "nav-item-active")}
            >
              <Icon className="size-[18px]" />
              <span>{label}</span>
              {pathname === href && (
                <span className="ml-auto size-1.5 rounded-full bg-primary" />
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-5">
          <div className="rounded-xl border bg-background p-3.5">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="flex size-7 items-center justify-center rounded-lg bg-accent">
                <Smartphone className="size-3.5 text-primary" />
              </span>
              数据范围
            </div>
            <p className="mt-3 truncate font-mono text-xs" title="全部采集端">
              全部采集端
            </p>
            <p className="mt-1 truncate text-[11px] text-muted-foreground">
              {connection.deviceKey ?? "全部设备"}
            </p>
            <Link
              href="/settings"
              className="mt-3 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground hover:text-primary"
            >
              管理连接
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
          <div className="flex items-center gap-2 px-2 text-[11px] text-muted-foreground">
            <Heart className="size-3 text-primary" />
            日常里的小小关心
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Heart className="size-4 text-primary lg:hidden" />
            <span>我的空间</span>
            <ChevronRight className="size-3" />
            <span className="text-foreground">{current.label}</span>
          </div>
          <Link
            href="/settings"
            className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
          >
            <span className="size-1.5 shrink-0 rounded-full bg-primary/60" />
            <span className="max-w-40 truncate sm:max-w-64">
              {new URL(connection.baseUrl).host}
            </span>
            <Settings2 className="size-3.5" />
          </Link>
        </header>
        <nav aria-label="移动端导航" className="mobile-nav">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs",
                pathname === href
                  ? "bg-accent font-medium text-primary"
                  : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
        <main id="main-content" className="page-content">
          {children}
        </main>
        <footer className="page-footer">
          <span>LitterLove · 让关心保持在线</span>
          <span>健康数据仅作日常记录参考</span>
        </footer>
      </div>
    </div>
  );
}

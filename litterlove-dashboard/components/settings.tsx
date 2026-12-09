"use client";

import { KeyRound, Link2, LogOut, Server, ShieldCheck } from "lucide-react";
import { useConnection } from "@/components/connection-provider";
import { ConnectionForm } from "@/components/connection-form";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function SettingsPage() {
  const { connection, clear } = useConnection();
  if (!connection) return null;
  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR CONNECTION</span>
          <h1>连接设置</h1>
          <p>管理你的服务地址、访问密钥与采集设备。</p>
        </div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <Card>
          <CardHeader className="border-b">
            <div className="flex items-center gap-2">
              <Link2 className="size-4 text-primary" />
              <h2 className="section-title">服务连接</h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              保存前将验证服务地址和 API Key。
            </p>
          </CardHeader>
          <CardContent>
            <ConnectionForm
              key={`${connection.baseUrl}:${connection.deviceKey}`}
              initial={connection}
            />
          </CardContent>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader className="border-b">
              <h2 className="section-title">连接说明</h2>
            </CardHeader>
            <CardContent className="space-y-6">
              {[
                {
                  icon: Server,
                  title: "服务地址",
                  text: "首次连接可通过环境变量预填服务地址。部署到其他机器时，填写 Next.js 运行环境能访问的地址；localhost 指向仪表盘所在的机器。",
                },
                {
                  icon: KeyRound,
                  title: "在哪里找到 API Key？",
                  text: "服务端首次启动时生成密钥，保存到 SQLite，并在启动输出中显示。后续启动沿用数据库中的密钥，不会再次打印。",
                },
                {
                  icon: ShieldCheck,
                  title: "配置保存在哪里？",
                  text: connection.remember
                    ? "当前配置保存在此浏览器的本地存储中。清除连接会移除这里保存的密钥。"
                    : "当前配置保存在此标签页的会话存储中。关闭标签页后需要重新配置。",
                },
              ].map(({ icon: Icon, title, text }) => (
                <div className="flex gap-3" key={title}>
                  <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <h3 className="text-xs font-medium">{title}</h3>
                    <p className="mt-2 text-xs leading-6 text-muted-foreground">
                      {text}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <h2 className="section-title">清除当前连接</h2>
              <p className="mt-1 text-xs leading-6 text-muted-foreground">
                移除此浏览器中保存的连接信息，返回首次配置页面。重新连接需要再次输入
                API Key。
              </p>
            </CardHeader>
            <CardContent>
              <Button variant="destructive" onClick={clear} className="h-9">
                <LogOut className="size-3.5" />
                清除连接
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

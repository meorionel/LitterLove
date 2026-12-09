"use client";

import { useState } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Server,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useConnection } from "./connection-provider";
import { normalizeConnection } from "@/lib/connection";
import { getData } from "@/lib/api";
import type { Connection } from "@/lib/types";

export function ConnectionForm({
  initial,
  onSaved,
}: {
  initial?: Connection;
  onSaved?: () => void;
}) {
  const { save } = useConnection();
  const [visible, setVisible] = useState(false);
  const [remember, setRemember] = useState(initial?.remember ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setSuccess(false);
    setBusy(true);
    try {
      const connection = normalizeConnection({ ...values, remember });
      const result = await getData<{ service: string; status: string }>(
        connection,
        "/",
        {},
        AbortSignal.timeout(15000),
      );
      if (result.service !== "litterlove-server" || result.status !== "ok")
        throw new Error("该地址未返回 LitterLove 服务，请检查服务地址。");
      // Validate the collector query too; an empty result is valid for a new collector.
      await getData(
        connection,
        "/api/samples",
        {
          ...(connection.deviceKey ? { device_key: connection.deviceKey } : {}),
          limit: 1,
        },
        AbortSignal.timeout(15000),
      );
      save(connection);
      setSuccess(true);
      onSaved?.();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "连接失败，请检查配置后重试。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset disabled={busy} className="space-y-5 disabled:opacity-70">
        <div className="space-y-2">
          <Label htmlFor="baseUrl">服务地址</Label>
          <div className="relative">
            <Server className="input-icon" />
            <Input
              id="baseUrl"
              name="baseUrl"
              type="url"
              required
              placeholder="https://server.example.com"
              defaultValue={
                initial?.baseUrl ?? process.env.NEXT_PUBLIC_LITTERLOVE_SERVER_URL ?? ""
              }
              className="h-11 pl-10"
              autoComplete="url"
            />
          </div>
          <p className="field-hint">
            填写 LitterLove-Server 的地址，可包含反向代理前缀。
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="apiKey">API Key</Label>
          <div className="relative">
            <KeyRound className="input-icon" />
            <Input
              id="apiKey"
              name="apiKey"
              type={visible ? "text" : "password"}
              required
              minLength={32}
              maxLength={4096}
              defaultValue={initial?.apiKey}
              placeholder="粘贴服务端生成的 API Key"
              className="h-11 pr-11 pl-10 font-mono text-xs"
              autoComplete="off"
              spellCheck={false}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={visible ? "隐藏 API Key" : "显示 API Key"}
              onClick={() => setVisible(!visible)}
              className="absolute top-1.5 right-1.5"
            >
              {visible ? <EyeOff /> : <Eye />}
            </Button>
          </div>
          <p className="field-hint">
            从服务端首次启动输出的 <code>API Key (first startup)</code> 后复制。
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="deviceKey">
              设备标识{" "}
              <span className="font-normal text-muted-foreground">
                （选填）
              </span>
            </Label>
            <Input
              id="deviceKey"
              name="deviceKey"
              maxLength={256}
              defaultValue={initial?.deviceKey}
              placeholder="全部设备"
              className="h-11 font-mono text-xs"
            />
            <p className="field-hint">填写后仅查看该设备。</p>
          </div>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/40 p-4">
          <div>
            <Label htmlFor="remember">记住此连接</Label>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {remember
                ? "API Key 将保存在此浏览器，适合个人设备。"
                : "仅保存在当前会话，关闭标签页后需重新配置。"}
            </p>
          </div>
          <Switch
            id="remember"
            checked={remember}
            onCheckedChange={setRemember}
          />
        </div>
      </fieldset>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {success && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-emerald-700"
        >
          <Check className="size-4" />
          连接已验证，配置已保存。
        </p>
      )}
      <Button type="submit" size="lg" className="h-11 w-full" disabled={busy}>
        {busy ? (
          <>
            <LoaderCircle className="animate-spin" />
            正在验证连接…
          </>
        ) : (
          <>
            {initial ? "验证并保存连接" : "连接并进入仪表盘"}
            <ArrowRight />
          </>
        )}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5" />
        密钥通过请求头发送，连接前会验证服务。
      </p>
    </form>
  );
}

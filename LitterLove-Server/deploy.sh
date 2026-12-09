#!/usr/bin/env bash
set -euo pipefail

project_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
config_file=${DEPLOY_CONFIG_FILE:-"$project_dir/.deploy.env"}

if [[ ! -f $config_file ]]; then
  printf '找不到部署配置：%s（可复制 .deploy.env.example）\n' "$config_file" >&2
  exit 1
fi

# This file is maintained by the deployer and may contain quoted shell values.
set -a
# shellcheck source=/dev/null
source "$config_file"
set +a

: "${DEPLOY_HOST:?请在部署配置中设置 DEPLOY_HOST}"
: "${DEPLOY_USER:?请在部署配置中设置 DEPLOY_USER}"
: "${DEPLOY_DIR:?请在部署配置中设置 DEPLOY_DIR}"

DEPLOY_PORT=${DEPLOY_PORT:-22}
DEPLOY_PM2_NAME=${DEPLOY_PM2_NAME:-litterlove-server}
DEPLOY_APP_ENV_FILE=${DEPLOY_APP_ENV_FILE:-"$project_dir/.env"}
DEPLOY_SSH_KEY=${DEPLOY_SSH_KEY:-}

if [[ $DEPLOY_APP_ENV_FILE != /* ]]; then
  DEPLOY_APP_ENV_FILE="$project_dir/$DEPLOY_APP_ENV_FILE"
fi
if [[ $DEPLOY_SSH_KEY && $DEPLOY_SSH_KEY != /* ]]; then
  DEPLOY_SSH_KEY="$project_dir/$DEPLOY_SSH_KEY"
fi

if [[ ! $DEPLOY_HOST =~ ^[a-zA-Z0-9._-]+$ || ! $DEPLOY_USER =~ ^[a-zA-Z_][a-zA-Z0-9._-]*$ ]]; then
  printf 'DEPLOY_HOST 或 DEPLOY_USER 格式无效\n' >&2
  exit 1
fi
if [[ ! $DEPLOY_PORT =~ ^[0-9]{1,5}$ ]] || (( 10#$DEPLOY_PORT < 1 || 10#$DEPLOY_PORT > 65535 )); then
  printf 'DEPLOY_PORT 必须在 1 到 65535 之间\n' >&2
  exit 1
fi
if [[ $DEPLOY_DIR != /* || $DEPLOY_DIR == / || $DEPLOY_DIR == *$'\n'* ]]; then
  printf 'DEPLOY_DIR 必须是服务器上的非根绝对路径\n' >&2
  exit 1
fi
if [[ ! $DEPLOY_PM2_NAME =~ ^[a-zA-Z0-9_-]+$ ]]; then
  printf 'DEPLOY_PM2_NAME 只能包含字母、数字、下划线和连字符\n' >&2
  exit 1
fi
if [[ ! -f $DEPLOY_APP_ENV_FILE ]]; then
  printf '找不到服务端环境变量文件：%s\n' "$DEPLOY_APP_ENV_FILE" >&2
  exit 1
fi
if [[ $DEPLOY_SSH_KEY && ! -f $DEPLOY_SSH_KEY ]]; then
  printf '找不到 SSH 私钥：%s\n' "$DEPLOY_SSH_KEY" >&2
  exit 1
fi
for command_name in ssh rsync; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf '本机缺少命令：%s\n' "$command_name" >&2
    exit 1
  fi
done

ssh_options=(-p "$DEPLOY_PORT" -o BatchMode=yes)
rsync_options=(-e "ssh -p $DEPLOY_PORT -o BatchMode=yes" --protect-args)
if [[ $DEPLOY_SSH_KEY ]]; then
  ssh_options+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o PasswordAuthentication=no)
  # rsync invokes SSH through a shell; reject characters that could alter its command.
  if [[ ! $DEPLOY_SSH_KEY =~ ^[a-zA-Z0-9_./-]+$ ]]; then
    printf 'DEPLOY_SSH_KEY 路径只能包含字母、数字、下划线、点、斜杠和连字符\n' >&2
    exit 1
  fi
  rsync_options=(-e "ssh -p $DEPLOY_PORT -o BatchMode=yes -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o PasswordAuthentication=no -i $DEPLOY_SSH_KEY" --protect-args)
fi

target="$DEPLOY_USER@$DEPLOY_HOST"
remote_dir=$(printf '%q' "$DEPLOY_DIR")
remote_name=$(printf '%q' "$DEPLOY_PM2_NAME")

printf '正在连接 %s，部署到 %s\n' "$target" "$DEPLOY_DIR"
if ! ssh "${ssh_options[@]}" "$target" true; then
  if [[ $DEPLOY_SSH_KEY ]]; then
    printf 'SSH 公钥认证失败。请确认对应公钥已加入服务器 %s 用户的 ~/.ssh/authorized_keys，且服务器允许公钥登录。\n' "$DEPLOY_USER" >&2
  fi
  exit 1
fi
ssh "${ssh_options[@]}" "$target" "mkdir -p -- $remote_dir && chmod 700 -- $remote_dir"

rsync -az --delete "${rsync_options[@]}" \
  "$project_dir/src/" "$target:$DEPLOY_DIR/src/"
rsync -az "${rsync_options[@]}" \
  "$project_dir/package.json" "$project_dir/bun.lock" "$target:$DEPLOY_DIR/"
rsync -az "${rsync_options[@]}" --chmod=F600 \
  "$DEPLOY_APP_ENV_FILE" "$target:$DEPLOY_DIR/.env"

ssh "${ssh_options[@]}" "$target" "bash -s -- $remote_dir $remote_name" <<'REMOTE'
set -euo pipefail
deploy_dir=$1
pm2_name=$2
export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"

for command_name in bun pm2; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf '服务器缺少命令：%s\n' "$command_name" >&2
    exit 1
  fi
done

cd -- "$deploy_dir"
bun install --frozen-lockfile --production
bun_path=$(command -v bun)
if pm2 describe "$pm2_name" >/dev/null 2>&1; then
  pm2 restart "$pm2_name" --update-env
else
  pm2 start "$bun_path" --name "$pm2_name" --interpreter none --cwd "$deploy_dir" -- run src/index.ts
fi
pm2 save
pm2 show "$pm2_name"
REMOTE

printf '部署完成。首次启动的 API Key 可从服务器 PM2 日志中查看：pm2 logs %s\n' "$DEPLOY_PM2_NAME"

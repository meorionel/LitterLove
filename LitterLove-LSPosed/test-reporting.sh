#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
task_tools="${PROBE_TOOLS:-/tmp/litterlove-probe/tools}"
export JAVA_HOME="${JAVA_HOME:-/nix/store/7yx817l98f450lm669sfx4riqw365vmb-openjdk-21.0.13.0.2+1/lib/openjdk}"
task_json="$task_tools/websocket/json-20240303.jar"
if [[ ! -f "$task_tools/websocket/Java-WebSocket-1.6.0.jar" ]]; then echo '请先运行 bash build.sh 准备 WebSocket 依赖' >&2; exit 1; fi
if [[ ! -f "$task_json" ]]; then curl -fL --retry 2 https://repo.maven.apache.org/maven2/org/json/json/20240303/json-20240303.jar -o "$task_json"; fi
echo "3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed  $task_json" | sha256sum -c -
export REPORT_TEST_CLASSPATH="build/report-test:$task_tools/websocket/Java-WebSocket-1.6.0.jar:$task_tools/websocket/slf4j-api-2.0.13.jar:$task_tools/websocket/slf4j-nop-2.0.13.jar:$task_json"
mkdir -p build/report-test
"$JAVA_HOME/bin/javac" -cp "$REPORT_TEST_CLASSPATH" -d build/report-test app/src/main/java/dev/litterlove/lsposed/ReportClient.java test/ReportClientIntegration.java
bun run test/report-client.ts

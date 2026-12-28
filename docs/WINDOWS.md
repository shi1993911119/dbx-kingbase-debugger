# Windows 10／11 x64 安装说明（0.10.3）

请从 [GitHub Release](https://github.com/shi1993911119/dbx-kingbase-debugger/releases/tag/v0.10.3) 下载 `io.github.shi1993911119.kingbase-debugger-0.10.3-windows-x64.dbxp`。该文件为未签名的 DBX 插件安装包，面向 64 位 Intel／AMD Windows。

## 接收方准备

1. 安装 Windows x64 版 DBX，版本需满足 `>=0.6.85`，并支持插件 Host API v1。建议与发送方使用相同版本。
2. 安装 64 位 Java 11 或以上，可用 Java 17／21。无需安装 Go、Node.js 或编译工具。插件不自带 Java。已安装 DBeaver 时也会尝试查找其自带的 JRE。
3. 将官方 Kingbase JDBC JAR 放在本机固定目录，例如 `C:\drivers\kingbase8-8.6.0.jar`。此专有驱动不随插件分发；若有权转交，可由发送方另行提供。不能填写发送方的 Mac 路径。
4. 数据库需为支持现有 PL/SQL 调试 API 的 KingbaseES Oracle 兼容模式；已验证的服务器版本为 `V008R006C007B0024`、`plsql_pldbgapi 1.3`。接收方账号需有目标对象和调试接口权限。

## 安装与使用

1. 在 DBX「插件中心 → 设置」允许手动安装未签名开发包，再选择 `.dbxp` 安装。
2. 在左侧右键金仓连接、过程或函数，选择「金仓调试」。也可以从顶部「金仓调试」进入，选择「DBX 金仓连接」。新增权限 `host.connections:read` 用于读取连接摘要。
3. 已有调试配置时，选择原配置并核对实际地址。新建时从 DBX 的「复制连接信息 → 连接 URL」粘贴无密码链接。在 JDBC 路径旁点「选择文件…」选中本机金仓驱动 `.jar`，或手动输入绝对路径。已有配置可在「连接详情与驱动」中更换文件。插件用 JDBC 直连，不复用 DBX 的 SSH、代理或 TLS 设置。更换 DBX 主机或账号后需同步修改调试配置。
4. 在本地输入密码，按需勾选「记住密码（Windows 凭据管理器）」，点「保存并连接」。下次右键可按关联自动连接并定位对象。遇到同名重载时选择签名。
5. 核对实际地址、过程或函数、参数后确认执行。也可手动搜索对象并填写参数，或粘贴 DECLARE／BEGIN 调用文本。
6. 连接及密码由每台电脑独立配置。安装包不携带发送方的连接配置、数据库密码或业务数据。

记住密码使用 Windows 凭据管理器，按当前 Windows 用户保存到本机，按插件连接 ID 与主机／端口／库名／用户名绑定。最多保存 2551 个 UTF-8 字节的密码；取消勾选并保存可删除。若系统策略禁止凭据存储，可取消记住后手工连接。升级、正常断开或关闭不会删除已记住的密码。

## 从旧开发版升级

0.10.3 与 0.9.3 使用相同的正式插件 ID `io.github.shi1993911119.kingbase-debugger`。旧 `local.kingbase.debugger` 的连接与系统凭据不会自动迁移，请在正式版重新配置一次。确认新连接成功后，可卸载旧开发版。

## 0.9.2 按钮修复（历史）

修复 0.9.0／0.9.1 在 Windows Chromium 沙箱内“测试成功，但保存并连接没有反应”的点击问题。DBX 插件 iframe 只开放 `allow-scripts`，未开放 `allow-forms`；旧版依赖原生表单的 submit 事件。0.9.2 将连接、参数确认、粘贴解析改为普通按钮直接处理，连接操作前先检查必填项。连接窗口和参数输入框支持单独按 Enter 确认；粘贴文本中的 Enter 保持换行。

0.9.2 在原开发版 ID 下安装时可保留已有连接和密码；0.9.3 采用上述新 ID，需重新配置。成功连接后窗口自动关闭并加载对象；失败时窗口内显示具体错误并允许重试。该修复已在真实 Chromium 的同类沙箱、实际 UI 点击和合成 RPC 中回归；仍需接收方在 Windows 版 DBX 中回验。

## 调试快捷键

在「变量与参数」中点击每行右侧的「复制」可复制完整值。也可点进只读值框，按 Ctrl+A 全选当前值，再按 Ctrl+C 复制。若一键复制失败，界面会自动全选该值。

Windows 上按 F8 单步跳过、F7 单步进入、F9 继续、Ctrl+F2 停止、Shift+F9 开始调试、Ctrl+F8 切换源码选中行断点。手动填写或粘贴导入后点「保存参数」，下一次按 Shift+F9 或点「开始调试」直接运行。先点击工作台使其获得焦点，输入框和弹窗中不触发。键位参照 DataGrip 默认 Windows 键映射。

## 找不到 Java 时

先检查是否安装了 Java 11+。启动器依次尝试 `DBX_KINGBASE_JAVA`、`JAVA_HOME\bin\java.exe`、常见 JDK／DBeaver 目录和 PATH，并跳过 Java 8／9／10。

若 Java 安装在自定义目录，可在 Windows「环境变量」新增用户变量：

- 名称：`DBX_KINGBASE_JAVA`
- 值：本机 `java.exe` 的绝对路径，例如 `C:\Program Files\Microsoft\jdk-21\bin\java.exe`。路径含空格时，变量值不用添加外层双引号。

设置后完全退出并重开 DBX。也可将 `JAVA_HOME` 指向 JDK 根目录。

## 验证范围

具体测试记录见项目 `docs/VALIDATION.md`。Windows x64 二进制在 Windows 11 ARM64 虚拟机的 x64 兼容运行环境验证；尚未在实体 Intel／AMD 电脑上的 DBX 内执行完整调试，也未在 Windows 10 上实测。Kingbase 真实数据库调试的既有验证来自 macOS；接收方首次建议使用独立测试过程检查断点和单步，再调试业务过程。

## 开发者构建

在 Windows 上安装 JDK 11+、Go 1.27.3 与 x64 版官方 `@dbx-app/plugin-cli@0.1.11`，设置 JAVA_HOME，并在项目根目录运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-windows.ps1
```

输出到 `dist/`。可用 `-JavaHome`、`-PluginCli` 和 `-OutputDirectory` 指定工具与输出位置。脚本只构建并打包插件，不连接数据库。

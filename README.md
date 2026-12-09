# luci-app-wired8021x

一个用于 OpenWrt 25.12 的 LuCI 有线 802.1X 插件。它给现有的 wpa_supplicant 有线认证服务提供管理页面，适合需要用 PEAP/MSCHAPv2 接入有线网络的路由器。

安装后打开 **网络 → 有线802.1X**。页面显示认证状态、运行接口和开机自启状态，支持手动启停和重连。拥有编辑权限的管理员可修改账号、密码、接口、CA 证书和服务器域名。现有密码始终留空显示，提交空值会保留原密码。最近事件仅包含时间和事件类型。

## 适用环境

- OpenWrt 25.12 系列及使用 APK 的同代固件，依赖 `luci-base`、`rpcd`、`ucode`、`ucode-mod-fs`、`wpad-mbedtls` 和 `wpa-cli`。
- 已有服务脚本位于 `/etc/init.d/wired8021x`。它通过 procd 启动 `wpa_supplicant -D wired`，读取 `/etc/wpa_supplicant-wan.conf`，控制套接字目录为 `/var/run/wpa_supplicant-wan`。
- 认证文件使用一个 PEAP/MSCHAPv2 的 `network` 块。默认示例设备为 `eth0`。使用其他设备时，请核对实际端口名称和管理链路。
- 1.0.1-r1 已在 Cudy TR3600 V1 的 OpenWrt 25.12-SNAPSHOT 上原位升级。OpenWrt 25.12.0 x86/64 隔离环境覆盖了安装、配置保存、回滚、LuCI ACL 和实际 PEAP/MSCHAPv2 握手。其他型号和固件分支请先在测试环境核对。

## 已有正常运行的认证服务

从项目的 **Releases** 下载 `luci-app-wired8021x-1.0.1-r1.apk` 和 `SHA256SUMS.txt`。从 LAN 保持管理连接，先备份现有认证文件及服务脚本，再将 APK 和校验文件上传到路由器的 `/tmp`。使用以下命令核对下载内容、预览安装并安装。

~~~sh
cd /tmp
sha256sum -c SHA256SUMS.txt
apk --no-network --repositories-file /dev/null add --allow-untrusted --simulate ./luci-app-wired8021x-1.0.1-r1.apk
apk --no-network --repositories-file /dev/null add --allow-untrusted ./luci-app-wired8021x-1.0.1-r1.apk
ubus call luci.wired8021x status
~~~

`--allow-untrusted` 仅用于本次安装未签名的本地包。预览需要确认依赖已就绪。安装只加入 LuCI 页面和 RPC 方法，沿用正在运行的认证服务和网络设置。

安装后重新打开 LuCI。在「认证状态」检查接口和 EAP 状态，再到 **网络 → 接口** 查看 WAN 的 DHCP 地址。界面菜单如仍使用旧缓存，可用新标签页打开 LuCI。

## 从零准备服务

取得网络管理员授权后，按其提供的账号、CA 和认证服务器完整域名填写[认证文件样例](examples/wpa_supplicant-wan.conf.example)，并在[服务脚本样例](examples/wired8021x.init)中核对 `-i` 指定的端口。建议从 LAN 配置，避免测试时失去管理连接。

把编辑完成的文件保存为 `/etc/wpa_supplicant-wan.conf` 和 `/etc/init.d/wired8021x`。由 root 持有，认证文件权限设为 `0600`，服务脚本设为 `0755`。将网络管理员提供的 PEM 格式 CA 证书放入 `/etc/wired8021x-ca/`。配置中的 `ca_cert` 和 `domain_match` 应与实际证书文件和服务端名称对应。预先核对 WAN 接口的上网设置由现有网络配置负责。

~~~sh
/etc/init.d/wired8021x start
/usr/sbin/wpa_cli -p /var/run/wpa_supplicant-wan -i eth0 status
~~~

将检查命令里的 `eth0` 换成实际认证接口。认证成功后可通过 LuCI 开启开机自启。已有认证服务的设备请按上一节安装。

## 保存与回滚

保存认证设置或接口后，正在运行的进程继续处理当前连接。新设置在下次服务启动或主动重连时生效。插件在首次有效修改前备份原认证文件、启动脚本、运行状态和开机自启状态。备份目录为 `/etc/wired8021x-luci/original/`，只有 root 可以访问。

需要撤销配置变更时，从 LAN 使用 **恢复首次备份**，或运行 `ubus call luci.wired8021x restore`。恢复可能短暂中断 WAN。卸载使用 `apk del luci-app-wired8021x`，会保留现有认证服务和备份。

## 构建与测试

- 在 OpenWrt 25.12 SDK 中安装 LuCI feeds，将本仓库放进 `package/luci-app-wired8021x/`，运行 `make defconfig` 和 `make package/luci-app-wired8021x/compile V=s`。
- 也可在 Linux 使用支持 `mkpkg` 的 apk-tools 3，运行 `APKTOOL=/path/to/apk.static fakeroot sh tools/build-apk.sh /existing/output/directory`。
- 测试环境与复现命令见[集成测试说明](tests/README.md)。

## 已知限制

接口列表按 Linux 提供的设备类型筛选，部分隧道接口也可能显示。请选实际承载认证的设备。某些 Argon 主题版本会在插件尚未生成首次备份时显示恢复按钮，此时 RPC 会拒绝恢复。1.0.1-r1 的真机验证保留了已有连接，未执行重启。

## 许可证

[MIT](LICENSE)

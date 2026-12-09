# luci-app-wired8021x

一个用于 OpenWrt 25.12 的 LuCI 有线 802.1X 插件。它给现有的 wpa_supplicant 有线认证服务提供管理页面，适合需要用 PEAP/MSCHAPv2 接入有线网络的路由器。

![Snipaste_2026-12-09_14-31-54](./assets/Snipaste_2026-12-09_14-31-54.png)

![Snipaste_2026-12-09_14-33-44](./D:/Snipaste/Snipaste_2026-12-09_14-33-44.png)

![Snipaste_2026-12-09_14-34-58](./assets/Snipaste_2026-12-09_14-34-58.png)

安装后打开 **网络 → 有线802.1X**。页面显示认证状态、运行接口和开机自启状态，支持手动启停和重连。拥有编辑权限的管理员可修改账号、密码、接口、CA 证书和服务器域名。现有密码始终留空显示，提交空值会保留原密码。最近事件仅包含时间和事件类型。

## 适用环境

- OpenWrt 25.12 系列及使用 APK 的同代固件，依赖 `luci-base`、`rpcd`、`ucode`、`ucode-mod-fs`、`wpad-mbedtls` 和 `wpa-cli`。
- 已有服务脚本位于 `/etc/init.d/wired8021x`。它通过 procd 启动 `wpa_supplicant -D wired`，读取 `/etc/wpa_supplicant-wan.conf`，控制套接字目录为 `/var/run/wpa_supplicant-wan`。
- 认证文件使用一个 PEAP/MSCHAPv2 的 `network` 块。默认示例设备为 `eth0`。使用其他设备时，请核对实际端口名称和管理链路。
- 1.0.1-r1 已在 Cudy TR3600 V1 的 OpenWrt 25.12-SNAPSHOT 上原位升级。OpenWrt 25.12.0 x86/64 隔离环境覆盖了安装、配置保存、回滚、LuCI ACL 和实际 PEAP/MSCHAPv2 握手。其他型号和固件分支请先在测试环境核对。

## 安装

### 已有认证服务

从 [v1.0.1-r1 Releases](https://github.com/FatUltraman/luci-app-wired8021x/releases/tag/v1.0.1-r1) 下载 `luci-app-wired8021x-1.0.1-r1.apk` 和 `SHA256SUMS.txt`。从 LAN 保持管理连接，先备份 `/etc/wpa_supplicant-wan.conf` 和 `/etc/init.d/wired8021x`。备份含认证信息，应存放在只有 root 可读的目录。

将两个下载文件上传到路由器的 `/tmp`，在路由器的 SSH 终端运行以下命令。

~~~sh
cd /tmp
sha256sum -c SHA256SUMS.txt
apk --no-network --repositories-file /dev/null add --allow-untrusted --simulate ./luci-app-wired8021x-1.0.1-r1.apk
~~~

校验通过且预览只涉及本插件时，再执行安装。

~~~sh
apk --no-network --repositories-file /dev/null add --allow-untrusted ./luci-app-wired8021x-1.0.1-r1.apk
~~~

`--allow-untrusted` 只用于这次安装本地未签名包。依赖缺失时，先检查与固件构建匹配的软件源和已安装包，尤其是当前提供 wpa_supplicant 的组件。安装沿用正在运行的认证服务和现有网络设置。

安装后用新标签页打开 LuCI，进入 **网络 → 有线802.1X**，按下文验证。

### 尚未配置有线认证

1. 取得网络管理员授权。按其提供的账号、CA 和认证服务器完整域名填写认证配置，并核对服务脚本中 `-i` 指定的端口。参照[认证文件样例](examples/wpa_supplicant-wan.conf.example)和[服务脚本样例](examples/wired8021x.init)。
2. 以 root 身份将填写好的文件保存为 `/etc/wpa_supplicant-wan.conf` 和 `/etc/init.d/wired8021x`，权限分别设为 `0600` 和 `0755`。将网络管理员提供的 PEM 证书放到 `/etc/wired8021x-ca/`，对应更新 `ca_cert` 和 `domain_match`。
3. 在 LAN 管理终端启动认证并检查结果。将命令里的 `eth0` 换成实际认证接口。

   ~~~sh
   /etc/init.d/wired8021x start
   /usr/sbin/wpa_cli -p /var/run/wpa_supplicant-wan -i eth0 status
   ~~~

4. 看到 `suppPortStatus=Authorized` 后，按上一节安装插件。WAN 的 DHCP 或其他联网方式在 LuCI **网络 → 接口** 设置。可在插件页面按需开启开机自启。

## 安装后怎么测试

在路由器的 SSH 终端运行以下命令。接口名为 `wan` 时，最后一条显示当前 WAN 状态。自定义接口名需要相应替换。

~~~sh
apk info -e luci-app-wired8021x
ubus call luci.wired8021x status
ubus call network.interface.wan status
~~~

| 检查 | 预期结果 |
| --- | --- |
| LuCI「认证设置」 | 管理员能看到当前账号、已配置的 CA 路径和服务器名称规则。密码框为空。 |
| 认证状态 | `running` 和 `available` 为 `true`，`activeDevice` 是实际认证端口。通过认证后显示 `AUTHENTICATED`、`Authorized` 和 `SUCCESS`。 |
| WAN | 使用 DHCP 的接口处于连接状态，并获取预期的 IPv4 地址。 |
| 自启 | 页面显示已开启，或者执行 `/etc/init.d/wired8021x enabled` 得到成功的退出状态。如需实测重启，在保留 LAN 或控制台访问的维护窗口验证。 |

只检查运行状态时无需保存或重连。需要实测修改、故障恢复和权限控制时，使用[隔离虚拟机集成测试](tests/README.md)。

## 排查问题

出现故障时，先查询插件状态和脱敏事件。遇到 RPC 对象不存在的提示，先按下表检查 APK 和 rpcd。

~~~sh
ubus call luci.wired8021x status
ubus call luci.wired8021x logs
~~~

| 现象 | 检查方法 |
| --- | --- |
| LuCI 上传后报 `UNTRUSTED signature` | 先对照 Releases 中的 SHA-256，再按安装小节通过 SSH 为这一个本地 APK 使用 `--allow-untrusted`。 |
| APK 预览报依赖缺失或冲突 | 用 `apk info -e wpad-mbedtls` 和 `apk info -e wpa-cli` 核对认证依赖。检查软件源与固件是否同一构建系列。 |
| 已安装但菜单缺失 | 重新登录或打开新标签页。运行 `ubus list luci.wired8021x`。如果对象未出现，执行 `/etc/init.d/rpcd reload` 后再查。 |
| 页面提示服务或配置格式不符 | 对照样例核对两份文件、服务脚本中的 `-D wired`、认证接口、单个 PEAP/MSCHAPv2 配置块和控制套接字目录。用 `ls -l` 查看文件归属和权限。 |
| 服务运行但控制接口暂无状态 | 看 `activeDevice`。用 `wpa_cli -p /var/run/wpa_supplicant-wan -i eth0 ping` 检查控制套接字，按实际设备改接口名。正常返回 `PONG`。 |
| 显示 EAP 失败或证书校验失败 | 查看「最近认证事件」，核对设备时间、管理员给出的 PEM CA、完整域名和认证账号。遇到持续失败，由网络管理员核对该端口的 802.1X 策略。 |
| 已通过认证但 WAN 没有地址 | 到 **网络 → 接口** 核对 WAN 设备、协议和链路状态。核对 DHCP 与该交换机端口的网络策略。 |
| 保存后配置接口不同于运行接口 | 已保存的接口在下次启动或重连时生效。需要立即生效时，从 LAN 发起重连。 |

反馈问题时附上固件版本、插件版本、`status` 和已脱敏的 `logs` 输出。请先处理其中的内部地址或设备标识，保管原始认证文件和备份。

## 保存与回滚

保存认证设置或接口后，正在运行的进程继续处理当前连接。新设置在下次服务启动或主动重连时生效。插件在首次有效修改前备份原认证文件、启动脚本、运行状态和开机自启状态。备份目录为 `/etc/wired8021x-luci/original/`，只有 root 可以访问。

需要撤销配置变更时，从 LAN 使用 **恢复首次备份**，或运行 `ubus call luci.wired8021x restore`。恢复可能短暂中断 WAN。卸载使用 `apk del luci-app-wired8021x`，会保留现有认证服务和备份。

## 从源码构建

- 在 OpenWrt 25.12 SDK 中安装 LuCI feeds，将本仓库放进 `package/luci-app-wired8021x/`，运行 `make defconfig` 和 `make package/luci-app-wired8021x/compile V=s`。
- 也可在 Linux 使用支持 `mkpkg` 的 apk-tools 3，运行 `APKTOOL=/path/to/apk.static fakeroot sh tools/build-apk.sh /existing/output/directory`。

## 已知限制

接口列表按 Linux 提供的设备类型筛选，部分隧道接口也可能显示。请选实际承载认证的设备。某些 Argon 主题版本会在插件尚未生成首次备份时显示恢复按钮，此时 RPC 会拒绝恢复。1.0.1-r1 的真机验证保留了已有连接，未执行重启。

## 许可证

[MIT](LICENSE)

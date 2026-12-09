# 隔离虚拟机集成测试

使用带 LuCI 的 OpenWrt 25.12 x86/64 虚拟机，安装 `wpad-mbedtls`、`wpa-cli` 和本插件，并保留控制台访问。测试会操作服务、临时移开 supplicant 入口并修改配置。仅在可丢弃的虚拟机中运行。

将 `examples/wired8021x.init` 和 `tests/integration.uc` 放到虚拟机的 `/tmp/`。以下命令要求 `eth0` 已存在并处于链路开启状态，且插件尚未创建首次备份。

~~~sh
set -e
test ! -e /etc/wired8021x-luci
cp /tmp/wired8021x.init /etc/init.d/wired8021x
chmod 0755 /etc/init.d/wired8021x
umask 077
{
    cat <<'EOF'
ctrl_interface=/var/run/wpa_supplicant-wan
ap_scan=0
network={
    key_mgmt=IEEE8021X
    eap=PEAP
    phase2="auth=MSCHAPV2"
EOF
    printf '    identity="%s"\n' "$(cat /proc/sys/kernel/random/uuid)"
    printf '    password="%s"\n' "$(cat /proc/sys/kernel/random/uuid)"
    echo '}'
} > /etc/wpa_supplicant-wan.conf
mkdir -p /etc/wired8021x-ca
awk '/BEGIN CERTIFICATE/,/END CERTIFICATE/ { print }; /END CERTIFICATE/ { exit }' \
    /etc/ssl/certs/ca-certificates.crt >/etc/wired8021x-ca/lab.pem
ip link add link eth0 name wan.test type vlan id 42
ip link set wan.test up
/etc/init.d/wired8021x enable
/etc/init.d/wired8021x start
sleep 1
echo disposable >/tmp/wired8021x-disposable-lab
ucode /tmp/integration.uc
~~~

测试经本机 ubus 调用实际安装的 RPC 对象。它覆盖配置保留、证书与域名字段、文件权限、日志脱敏、原备份校验和断点恢复。企业网络上的验证还需要实际交换机、CA 和接入授权。

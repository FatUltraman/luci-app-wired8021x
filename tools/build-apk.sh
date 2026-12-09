#!/bin/sh
# Portable noarch build. Run in Linux with apk-tools v3 (mkpkg enabled).
set -eu
dest=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."
apktool="${APKTOOL:-apk}"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT HUP INT TERM
mkdir -p "$stage/root/www"
cp -R root/. "$stage/root/"
cp -R htdocs/. "$stage/root/www/"
find "$stage/root" -type d -exec chmod 0755 {} \;
find "$stage/root" -type f -exec chmod 0644 {} \;
chmod 0755 "$stage/root/usr/libexec/rpcd/luci.wired8021x"
# OpenWrt APKs install payloads as root. Use fakeroot or a disposable build VM.
chown -R 0:0 "$stage/root"
cat >"$stage/refresh" <<'EOF'
#!/bin/sh
[ -z "$IPKG_INSTROOT$PKG_INSTROOT" ] || exit 0
rm -f /tmp/luci-indexcache.*
[ ! -x /etc/init.d/rpcd ] || /etc/init.d/rpcd reload
exit 0
EOF
chmod 0755 "$stage/refresh"
name=luci-app-wired8021x
version=$(sed -n 's/^PKG_VERSION:=//p' Makefile)-r$(sed -n 's/^PKG_RELEASE:=//p' Makefile)
deps=$(sed -n 's/^LUCI_DEPENDS:=//p' Makefile | tr -d +)
"$apktool" mkpkg --info "name:$name" --info "version:$version" --info arch:noarch \
  --info 'description:LuCI wired 802.1X management for an existing procd service' \
  --info "depends:$deps" --info license:MIT --info "origin:$name" \
  --script "post-install:$stage/refresh" --script "post-upgrade:$stage/refresh" \
  --script "post-deinstall:$stage/refresh" --files "$stage/root" \
  --output "$dest/$name-$version.apk"

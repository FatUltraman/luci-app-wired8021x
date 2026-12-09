include $(TOPDIR)/rules.mk

PKG_VERSION:=1.0.1
PKG_RELEASE:=1
PKG_LICENSE:=MIT
LUCI_TITLE:=Wired 802.1X authentication for an existing procd service
LUCI_DEPENDS:=+luci-base +rpcd +ucode +ucode-mod-fs +wpa-cli +wpad-mbedtls
LUCI_PKGARCH:=all

define Package/luci-app-wired8021x/postrm
#!/bin/sh
[ -z "$${IPKG_INSTROOT}$${PKG_INSTROOT}" ] || exit 0
rm -f /tmp/luci-indexcache.*
[ ! -x /etc/init.d/rpcd ] || /etc/init.d/rpcd reload
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk

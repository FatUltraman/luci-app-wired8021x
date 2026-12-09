// Run as root ONLY in a disposable OpenWrt VM provisioned as described in README.
'use strict';
import * as fs from 'fs';
import { connect } from 'ubus';
const conf='/etc/wpa_supplicant-wan.conf', init='/etc/init.d/wired8021x';
const dir='/etc/wired8021x-luci', caDir='/etc/wired8021x-ca';
if (trim(fs.readfile('/tmp/wired8021x-disposable-lab') || '')!='disposable' ||
	index(fs.readfile('/etc/openwrt_release') || '',"DISTRIB_TARGET='x86/64'")<0)
	die('Disposable x86/64 VM required');
const bus=connect(), object='luci.wired8021x';
function rpc(m,args) { return bus.call(object,m,args || {}); }
let count=0;
function check(test,label) { if (!test) die('FAILED '+label); printf('ok %d - %s\n',++count,label); }
function success(m,a) { let r=rpc(m,a); if (!r?.ok) die('Unexpected '+m+' failure: '+(r?.code || 'ubus')); return r; }
let s=success('status');
const config0=fs.readfile(conf), init0=fs.readfile(init), net0=fs.readfile('/etc/config/network');
check(!s.backup && s.running && s.boot && s.available && s.activeDevice=='eth0','running legacy fixture, live control socket');
let legacySettings=success('settings');
let legacyIdentity=match(config0,/identity="([^"]+)"/)[1];
check(legacySettings.identity==legacyIdentity && !exists(legacySettings,'password'),
	'quoted legacy account is loaded without its password');
check(index(s.devices,'wan.test')>=0 && index(s.devices,'br-lan')<0,'selectable device list');
let user=trim(fs.readfile('/proc/sys/kernel/random/uuid'))+' 测试 " # \\';
let secret=trim(fs.readfile('/proc/sys/kernel/random/uuid'))+' 密码 " # \\';
let a={revision:s.revision, identity:'',password:'',ca:'',domain:''};
check(rpc('save',{...a,password:'bad\nvalue'}).code=='input','reject embedded newline');
check(rpc('save',{...a,ca:'../test.pem',domain:'aaa.example'}).code=='certificate','reject traversal');
check(rpc('control',{action:'reload'}).code=='input','reject unsupported action');
check(rpc('setInterface',{revision:s.revision,device:'br-lan'}).code=='device','protect management bridge');
check(rpc('setInterface',{revision:s.revision,device:'eth1'}).code=='device','protect known LAN port');
check(!fs.lstat(dir+'/original') && fs.readfile(conf)==config0,'invalid requests preserve live configuration');
check(fs.chmod(conf,0644),'fixture starts with legacy permissive config');
success('control',{action:'enable'});
check(fs.stat(conf).mode==0600 && fs.readfile(conf)==config0,'first service operation restricts credential file permissions');
s=success('status'); a.revision=s.revision;
success('save',a);
check(fs.readfile(conf)==config0,'blank credentials retain original bytes');
check(fs.readfile(dir+'/original/config')==config0 && fs.readfile(dir+'/original/init')==init0,'original snapshot byte-for-byte');
check(fs.stat(dir).mode==0700 && fs.stat(dir+'/original/config').mode==0600 && fs.stat(conf).mode==0600,'private modes');
check(rpc('save',a).code=='stale','reject stale page revision');
let snapshot=dir+'/original/config', moved=snapshot+'.test';
check(fs.rename(snapshot,moved),'stage missing original backup member');
let blocked = !rpc('status')?.backup && rpc('control',{action:'disable'})?.code=='storage';
fs.rename(moved,snapshot);
check(blocked,'partial backup is reported unavailable and mutations are blocked');
a.revision=success('status').revision;
success('save',{...a,identity:user,password:secret,ca:'lab.pem',domain:'radius.example.test'});
let content=fs.readfile(conf);
check(index(content,'password='+hexenc(secret))>=0 && index(content,'identity='+hexenc(user))>=0,'quotes and UTF-8 bytes encoded for supplicant');
check(index(content,'domain_match="radius.example.test"')>=0 && index(content,'ca_cert="'+caDir+'/lab.pem"')>=0,'CA and exact server name persisted');
let edited=success('settings');
check(edited.identity==user && edited.caPath==caDir+'/lab.pem' &&
	edited.domainMatch=='radius.example.test' && !exists(edited,'password') &&
	index(sprintf('%J',edited),secret)<0, 'hex-encoded account and active CA and domain loaded selectively');
s=success('status');
check(s.hasCA && s.hasDomain && s.hasPassword && !exists(s,'identity') && !exists(s,'password'),'status returns presence only');
check(rpc('save',{...a,revision:s.revision,ca:'lab.pem',domain:'*.example.test'}).code=='certificate','reject wildcard server name');
fs.writefile(conf,config0+'\nnetwork={\n}\n');
check(rpc('status').code=='layout' && rpc('save',a).code=='layout','refuse ambiguous multi-network config');
fs.writefile(conf,content);
let oldPolicy=replace(content,'ca_cert="'+caDir+'/lab.pem"','ca_cert="/etc/ssl/certs/ca-certificates.crt"');
oldPolicy=replace(oldPolicy,'domain_match="radius.example.test"','domain_suffix_match="example.test"');
fs.writefile(conf,oldPolicy);
let suffixSettings=success('settings');
check(suffixSettings.caPath=='/etc/ssl/certs/ca-certificates.crt' &&
	!suffixSettings.domainMatch && suffixSettings.domainSuffixMatch=='example.test',
	'external CA path and domain suffix loaded without reinterpretation');
success('save',{...a,revision:suffixSettings.revision});
check(fs.readfile(conf)==oldPolicy,'unchanged external CA and suffix remain byte-for-byte');
fs.writefile(conf,content);
s=success('status');
a.revision=s.revision;
success('save',a);
check(fs.readfile(conf)==content,'blank edit preserves password and server validation');
s=success('status');
success('setInterface',{revision:s.revision,device:'wan.test'});
s=success('status');
check(s.device=='wan.test' && s.activeDevice=='eth0' && s.running,'interface save leaves running client on original device');
check(fs.readfile(init)==replace(init0,'-i eth0','-i wan.test'),'only interface token changed');
success('control',{action:'disable'}); s=success('status');
check(!s.boot && s.running,'autostart disable does not stop runtime');
success('control',{action:'stop'}); check(!success('status').running,'runtime stop');
success('control',{action:'start'}); sleep(500);
s=success('status');
check(s.running && s.activeDevice=='wan.test' && s.available,'start uses staged profile and control socket');
success('control',{action:'restart'}); sleep(500);
check(success('status').running,'explicit reconnect');
success('control',{action:'enable'}); check(success('status').boot,'enable autostart');
system(['logger','-p','daemon.notice','-t','wpa_supplicant','wan.test: CTRL-EVENT-EAP-FAILURE private-tail=omit']);
sleep(200);
let log=success('logs'), payload=sprintf('%J',log);
check(index(payload,'CTRL-EVENT-EAP-FAILURE')>=0 && index(payload,'private-tail')<0 && index(payload,secret)<0,'allowlisted logger output removes event payload');
let lock=fs.open(dir+'/lock','ae',0600); lock.lock('x');
check(rpc('control',{action:'stop'}).code=='busy','concurrent writer excluded'); lock.close();
fs.writefile(dir+'/restoring','1\n');
check(rpc('control',{action:'stop'}).code=='recover','unfinished rollback blocks new changes');
const wpa='/usr/sbin/wpa_supplicant';
check(!fs.lstat(wpa+'.test') && fs.rename(wpa,wpa+'.test'),'simulate supplicant startup failure');
let failed = !rpc('restore')?.ok && !!fs.lstat(dir+'/restoring');
fs.rename(wpa+'.test',wpa);
check(failed,'failed restart retains rollback marker');
success('restore'); sleep(500); s=success('status');
check(fs.readfile(conf)==config0 && fs.readfile(init)==init0,'rollback restores both original files');
check(s.boot && s.running && s.activeDevice=='eth0' && !s.recovering,'rollback restores service state');
check(fs.readfile('/etc/config/network')==net0,'network configuration unchanged');
printf('PASS %d checks\n',count);

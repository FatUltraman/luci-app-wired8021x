'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

// Status first, credential edits second, diagnostic events last. Use the active
// LuCI theme's section, field, button and responsive form styles.
const obj = 'luci.wired8021x';
const caDirectory = '/etc/wired8021x-ca/';
const method = (name, params) => rpc.declare({ object:obj, method:name, params:params || [], reject:true });
const status = method('status'), logs = method('logs');
const settings = method('settings');
const save = method('save',['revision','identity','password','ca','domain']);
const bind = method('setInterface',['revision','device']);
const control = method('control',['action']), restore = method('restore');
const messages = {
	input:'输入格式有误。账号和密码最多 253 字节，不能包含控制字符。',
	certificate:'请同时选择 IT 提供的 PEM 证书并填写完整的认证服务器域名。',
	layout:'现有服务或认证配置与本插件支持的格式不符。请从 LAN 管理终端核对原文件。',
	storage:'备份目录类型、所有者或权限异常。', io:'文件读写失败，请检查剩余空间及文件权限。',
	backup:'没有可用的原始备份。', busy:'另一次操作尚未结束，请稍后重试。',
	stale:'其他会话已修改配置。请刷新页面，核对后重新填写。',
	running_interface:'运行接口与服务脚本不一致。请从 LAN 管理终端核对后再做首次修改。',
	service:'服务操作失败，请检查 procd 状态。', device:'该接口不可选，请重新检查接口列表。',
	recover:'上次恢复未完成，请再次执行恢复。', logs:'暂时无法读取认证事件。'
};
const events = {
	'CTRL-EVENT-EAP-STARTED':'开始 EAP 认证','CTRL-EVENT-EAP-SUCCESS':'EAP 认证成功',
	'CTRL-EVENT-EAP-FAILURE':'EAP 认证失败','CTRL-EVENT-EAP-TLS-CERT-ERROR':'服务器证书校验失败',
	'CTRL-EVENT-CONNECTED':'控制端报告已连接','CTRL-EVENT-DISCONNECTED':'控制端报告已断开'
};
function field(id, title, node, hint) {
	node.id = id;
	return E('div',{class:'cbi-value'},[
		E('label',{class:'cbi-value-title',for:id},title),
		E('div',{class:'cbi-value-field'},[node, hint ? E('div',{class:'cbi-value-description'},hint) : ''])
	]);
}
function section(title, items) {
	return E('section',{class:'cbi-section'},[E('h3',{},title), ...items]);
}
function state(s) {
	if (!s.running) return '已停止';
	if (!s.available) return '运行中，控制接口暂无状态';
	if (s.pae === 'AUTHENTICATED' && s.port === 'Authorized') return '已通过 802.1X 认证';
	if (s.eap === 'FAILURE' || s.pae === 'HELD') return '认证失败';
	return '等待认证 · ' + s.pae + ' / ' + s.port;
}
function confirmChange(title, detail, run) {
	ui.showModal(title, [E('p',{},detail), E('div',{class:'right'},[
		E('button',{class:'btn',click:ui.hideModal},'取消'), ' ',
		E('button',{class:'btn cbi-button-action',click:() => { ui.hideModal(); return run(); }},'确认')
	])]);
}
return view.extend({
	load() { return Promise.all([status(),logs(),L.hasViewPermission() ? settings() : null]); },
	render(data) {
		const [original, recent, loadedSettings] = data;
		let formRevision = original.revision;
		const writable = !!L.hasViewPermission();
		const canEditSettings = writable && loadedSettings?.ok && loadedSettings.revision === original.revision;
		let busy = false, buttons = [], live = E('p',{'aria-live':'polite'}), detail = E('p');
		const boot = E('span'), caState = E('p'), logView = E('div');
		const warn = msg => ui.addNotification(null,E('p',{},msg),'warning');
		const error = r => messages[r && r.code] || '操作未完成。请检查 RPC 连接、权限和插件版本。';
		function btn(label, fn, primary) {
			const el = E('button',{type:'button',class:'btn '+(primary?'cbi-button-action':'cbi-button-neutral'),
				disabled:!writable || null,click:() => { if (!busy && writable) fn(); }},label);
			buttons.push(el); return el;
		}
		async function act(fn, after, reload) {
			if (busy) return;
			busy = true; buttons.forEach(b => b.disabled=true);
			try {
				const r = await fn();
				if (!r || !r.ok) { warn(error(r)); return; }
				if (after) await after(r);
				if (reload) { window.location.reload(); return; }
				const s = await status();
				if (!s.ok) { warn(error(s)); return; }
				paint(s);
				ui.addNotification(null,E('p',{},'操作已完成。'),'info');
			}
			catch (_) { warn('RPC 请求未完成，请刷新状态后核对结果。'); }
			finally { busy=false; buttons.forEach(b=>b.disabled=!writable); }
		}
		const recovery = () => confirmChange('恢复首次备份', '将覆盖当前认证配置及服务脚本，并恢复首次修改前的运行和自启状态。WAN 认证可能短暂中断。',()=>act(restore,null,true));
		if (!original.ok) return E('div',{},[E('h2',{},'有线802.1X'), E('p',{},error(original)),
			original.backup ? btn('恢复首次备份', recovery) : '']);
		const username = E('input',{type:'text',autocomplete:'off',maxlength:253});
		const passwd = E('input',{type:'password',autocomplete:'new-password',maxlength:253,disabled:!writable || null});
		const select = opts => E('select',{disabled:!writable || null},opts);
		const option = (k,v) => E('option',{value:k},v);
		const iface = select([option(original.device,original.device), ...original.devices.filter(d=>d!==original.device).map(d=>option(d,d))]);
		const cert = select([]);
		const domain = E('input',{type:'text',autocomplete:'off',maxlength:253});
		const currentCA = E('div');
		const currentSuffix = E('div');
		let baseline;
		function fillSettings(config) {
			const currentCert = original.certs.find(name=>caDirectory+name===config.caPath) || '';
			baseline = {identity:config.identity || '', cert:currentCert, domain:config.domainMatch || ''};
			username.value = baseline.identity;
			domain.value = baseline.domain;
			cert.replaceChildren(option('',config.caPath?'保留当前 CA':'选择 CA 证书'), ...original.certs.map(c=>option(c,c)));
			cert.value = currentCert;
			currentCA.textContent = config.caPath ? '当前 CA 文件 '+config.caPath : '';
			currentSuffix.textContent = config.domainSuffixMatch ? '当前服务器域名后缀 '+config.domainSuffixMatch : '';
		}
		if (canEditSettings) fillSettings(loadedSettings);
		const controlButton = (label, action, question) => btn(label,()=>confirmChange(label,question,()=>act(()=>control(action))));
		const runBtn = btn('',()=> {
			const running = runBtn.dataset.running === 'yes';
			confirmChange(running?'停止认证':'启动认证', running?'停止后 WAN 端口可能失去网络访问。':'按已保存的接口和认证配置启动服务。',()=>act(()=>control(running?'stop':'start')));
		});
		const bootBtn = btn('',()=>act(()=>control(bootBtn.dataset.boot==='yes'?'disable':'enable')));
		const restoreBtn = btn('恢复首次备份',recovery);
		const apply = btn('保存认证设置',()=> {
			const nextIdentity = username.value === baseline.identity ? '' : username.value;
			const nextCert = cert.value || baseline.cert;
			const nextDomain = domain.value || baseline.domain;
			const changeTLS = nextCert !== baseline.cert || nextDomain !== baseline.domain;
			if (changeTLS && (!nextCert || !nextDomain)) { warn(messages.certificate); return; }
			return act(()=>save(formRevision,nextIdentity,passwd.value,changeTLS?nextCert:'',changeTLS?nextDomain:''),async r=>{
				formRevision = r.revision;
				passwd.value = '';
				const updated = await settings();
				if (updated.ok && updated.revision === formRevision) fillSettings(updated);
				else warn(error(updated.ok ? {code:'stale'} : updated));
			});
		},true);
		function paint(s) {
			live.textContent = state(s);
			detail.textContent = '运行接口 '+(s.activeDevice || '—')+'　配置接口 '+s.device+'　EAP '+s.eap;
			boot.textContent = s.boot?'已开启':'已关闭';
			runBtn.textContent = s.running?'停止认证':'启动认证'; runBtn.dataset.running = s.running?'yes':'no';
			bootBtn.textContent = s.boot?'关闭自启':'开启自启'; bootBtn.dataset.boot = s.boot?'yes':'no';
			restoreBtn.hidden = !s.backup;
			caState.textContent = (s.hasCA?'已配置 CA':'未配置 CA')+'，'+(s.hasDomain?'已配置服务器名称校验':'未配置服务器名称校验')+
				(s.privateConfig?'。':'。当前认证文件的权限将在首次有效修改时收紧至 0600。')+
				(s.recovering?' 上次恢复未完成，请再次恢复。':'');
		}
		function paintLogs(r) {
			logView.replaceChildren();
			if (!r.ok || !r.events.length) {
				logView.textContent = r.ok?'最近的系统日志中没有匹配的认证事件。':error(r); return;
			}
			const list = E('ul');
			r.events.slice().reverse().forEach(v=>list.append(E('li',{},v.time+'　'+events[v.event])));
			logView.append(list);
		}
		paint(original); paintLogs(recent);
		poll.add(async () => {
			if (busy) return;
			try {
				const [s,r] = await Promise.all([status(),logs()]);
				if (!busy) { if (s.ok) paint(s); else live.textContent=error(s); paintLogs(r); }
			} catch (_) { live.textContent='状态刷新失败，请检查管理连接。'; }
		},10);
		return E('div',{},[E('h2',{},'有线802.1X'),
			section('认证状态',[live,detail,E('p',{},[runBtn,' ',controlButton('重连','restart','将按磁盘上的配置重启认证进程，WAN 访问可能短暂中断。')]),
				E('p',{},['开机自启　',boot,'　',bootBtn])]),
			section('认证设置',[caState, ...(canEditSettings ? [
				field('w8-user','账号',username,original.hasIdentity?'留空保留原账号。':'填写公司 IT 分配的账号。'),
				field('w8-pass','新密码',passwd,original.hasPassword?'已配置，留空保留。':'填写认证密码。'),
				field('w8-ca','CA 证书',cert,['将 IT 确认的 PEM 证书放入 '+caDirectory+' 后可选择。',currentCA]),
				field('w8-domain','服务器完整域名',domain,['更改验证设置时，选择 CA 并填写 IT 指定的完整域名。',currentSuffix]),
				E('p',{},'保存后，下次启动或重连时使用新设置。'),apply
			] : [E('p',{},writable ? error(loadedSettings?.ok ? {code:'stale'} : loadedSettings) : '查看账号、证书和域名需要编辑权限。')])]),
			section('认证接口',[field('w8-if','设备',iface,'选择承载有线 802.1X 的设备。接口变更在下次启动或重连时生效。'),
				btn('保存接口',()=>act(()=>bind(formRevision,iface.value),r=>{ formRevision=r.revision; }))]),
			section('最近认证事件',[logView]),section('恢复',[E('p',{},'首次修改前会备份现有配置、服务脚本、运行状态和自启状态。'),restoreBtn])]);
	},
	handleSaveApply:null,handleSave:null,handleReset:null
});

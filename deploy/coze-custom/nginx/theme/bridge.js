/*
 * 无穹 Agent Lab · 智能体工作台桥接脚本
 * 1. 把工作台内部路由变化通过 postMessage 通知本站父页面；
 * 2. 登录态失效时请求父页面重新走单点登录；
 * 3. 接受父页面的导航指令；
 * 4. 把工作台里的品牌字样统一为「无穹 / 智能体工作台」，并固定为简体中文。
 * 不读取、不上传任何业务数据。
 */
(function () {
  var BRAND = '智能体工作台';
  var lastPath = '';
  var applying = false;

  function send(payload) {
    try {
      window.parent.postMessage(Object.assign({ source: 'wuqiong-coze' }, payload), '*');
    } catch { /* 独立打开时没有父页面，忽略 */ }
  }

  function notify(force) {
    var path = location.pathname + location.search;
    if (!force && path === lastPath) return;
    lastPath = path;
    send({ event: 'route', path: path, title: document.title });
  }

  function signinRequired() {
    if (location.pathname.indexOf('/sign') !== 0) return;
    send({ event: 'signin-required' });
  }

  /* ---------- 品牌统一 ---------- */

  var TEXT_MAP = [
    [/Welcome to Coze\s*[-－—]?\s*Open\s*Source/gi, '欢迎使用无穹智能体工作台'],
    [/Welcome to Coze/gi, '欢迎使用无穹'],
    [/Please enter your email address/gi, '请输入邮箱地址'],
    [/Please enter your password/gi, '请输入密码'],
    [/Sign up/gi, '注册'],
    [/Register/g, '注册'],
    [/Log in/g, '登录'],
    [/Personal Space/g, '我的空间'],
    [/Team Space/g, '团队空间'],
    [/扣子\s*[-－—]?\s*开源版/g, BRAND],
    [/扣子\s*Studio/gi, BRAND],
    [/Coze\s*Studio/gi, BRAND],
    [/扣子/g, '无穹'],
    [/COZE/g, '无穹'],
    [/Coze/gi, '无穹']
  ];

  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, INPUT: 1, CODE: 1, PRE: 1 };
  var SKIP_SELECTOR = 'textarea,input,pre,code,[contenteditable="true"],[contenteditable=""],.cm-editor,.monaco-editor,.semi-input,.semi-input-textarea';

  function rebrandText(root) {
    if (!root || applying) return;
    var signPage = location.pathname.indexOf('/sign') === 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var value = node.nodeValue;
        if (!value) return NodeFilter.FILTER_REJECT;
        if (!signPage && !/coze|扣子|Personal Space|Team Space/i.test(value)) return NodeFilter.FILTER_REJECT;
        var el = node.parentElement;
        if (!el || SKIP_TAGS[el.tagName]) return NodeFilter.FILTER_REJECT;
        if (el.closest && el.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
        // 只处理界面短文案，避免改写用户输入或模型长文本。
        if (value.trim().length > 40) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var batch = [];
    while (walker.nextNode()) batch.push(walker.currentNode);
    if (!batch.length) return;
    applying = true;
    for (var i = 0; i < batch.length; i++) {
      var next = batch[i].nodeValue;
      for (var j = 0; j < TEXT_MAP.length; j++) next = next.replace(TEXT_MAP[j][0], TEXT_MAP[j][1]);
      if (next !== batch[i].nodeValue) batch[i].nodeValue = next;
    }
    applying = false;
  }

  function rebrandLogo() {
    if (document.querySelector('.wq-brand-mark')) return;
    var host = document.querySelector('.coz-layout span[role="img"]');
    if (!host) return;
    var rect = host.querySelector('svg rect');
    if (!rect || (rect.getAttribute('fill') || '').toUpperCase() !== '#4D53E8') return;
    host.innerHTML = '<span class="wq-brand-mark" aria-label="无穹">∞</span>';
  }

  // 登录页左上角是一整块 160x64 的「扣子」品牌 SVG（含吉祥物与字标），整体替换掉。
  function rebrandSignBrand() {
    var svg = document.querySelector('span[role="img"] svg[viewBox="0 0 160 64"]');
    if (!svg) return;
    var host = svg.parentElement;
    if (!host || host.querySelector('.wq-brand-mark2')) return;
    host.innerHTML = '<span class="wq-brand-mark2" aria-label="无穹">∞</span><span class="wq-brand-name">无穹</span>';
  }

  function rebrandAttrs() {
    var map = {
      'Please enter your email address': '请输入邮箱地址',
      'Please enter your password': '请输入密码'
    };
    var inputs = document.querySelectorAll('input[placeholder]');
    for (var i = 0; i < inputs.length; i++) {
      var next = map[inputs[i].getAttribute('placeholder')];
      if (next) inputs[i].setAttribute('placeholder', next);
    }
  }

  // 学生不需要知道工作台底层还提供自助注册，隐藏注册入口，统一走本站账号。
  function hideRegister() {
    var nodes = document.querySelectorAll('button, a, [role="button"]');
    for (var i = 0; i < nodes.length; i++) {
      var text = (nodes[i].textContent || '').trim();
      if (/^(注册|Register|Sign up)$/i.test(text)) nodes[i].style.display = 'none';
    }
  }

  function fixTitle() {
    if (document.title !== BRAND) document.title = BRAND;
  }

  function rebrand() {
    fixTitle();
    rebrandLogo();
    rebrandSignBrand();
    rebrandText(document.body);
    rebrandAttrs();
    hideRegister();
    if (document.documentElement.lang !== 'zh-CN') document.documentElement.lang = 'zh-CN';
  }

  var rebrandTimer = null;
  function scheduleRebrand() {
    if (rebrandTimer) return;
    rebrandTimer = setTimeout(function () { rebrandTimer = null; rebrand(); }, 250);
  }

  var pushState = history.pushState;
  var replaceState = history.replaceState;
  history.pushState = function () { pushState.apply(this, arguments); notify(true); scheduleRebrand(); };
  history.replaceState = function () { replaceState.apply(this, arguments); notify(true); scheduleRebrand(); };
  window.addEventListener('popstate', function () { notify(true); scheduleRebrand(); });

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || data.source !== 'wuqiong-web') return;
    if (data.event === 'navigate' && typeof data.path === 'string' && data.path.charAt(0) === '/') {
      location.href = data.path;
    }
  });

  function boot() {
    notify(true);
    signinRequired();
    rebrand();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  setInterval(function () {
    signinRequired();
    notify(false);
    rebrand();
  }, 1500);
})();

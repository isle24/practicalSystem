(() => {
  const root = document.getElementById('iam-result');
  const { client } = root.dataset;
  const completionId = history.state?.iamCompletion;
  const sessionId = root.dataset.phase === 'resume'
    ? completionId ?? history.state?.iamRegistration
    : root.dataset.sessionId;
  const title = document.getElementById('result-title');
  const message = document.getElementById('result-message');
  const form = document.getElementById('account-form');
  const button = document.getElementById('login-button');
  const card = root.querySelector('.result-card');
  const steps = root.querySelectorAll('.steps li');
  const verified = root.dataset.verified === '1';
  const desktop = root.dataset.desktop === '1';
  const pendingLoginKey = 'practical:iam-fixed-login';
  const home = client === 'H5' ? '/h5/index.html' : '/pc/index.html';
  let stage = 'create';
  let busy = false;
  let toastTimer;
  let registrationRequest;
  let progressTimer;
  let retryAt = 0;

  async function request(action, body) {
    stage = action.split('?')[0];
    const { request: apiRequest } = await import('./api/client');
    return apiRequest(`/auth/iam/${action}`, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      referrer: '', referrerPolicy: 'same-origin',
      ...(body ? { body: JSON.stringify(body) } : {}),
      refreshOnUnauthorized: false,
    });
  }

  function setTitle(text) {
    title.textContent = text;
    document.title = `${text} · 实践管理系统`;
  }

  function progress(current) {
    steps.forEach((step, index) => {
      step.classList.toggle('is-complete', index < current - 1);
      step.classList.toggle('is-current', index === current - 1);
      if (index === current - 1) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    });
  }

  function failed(error) {
    const code = error.payload?.error || (typeof error.code === 'string' ? error.code : 'connection_failed');
    const accountIssue = ['account_missing', 'account_unavailable', 'registration_ineligible', 'identity_ambiguous', 'identity_changed'].includes(code);
    root.dataset.phase = 'result';
    if (accountIssue) setTitle(code === 'account_missing' ? '系统账号尚未就绪' : '需要核对系统账号');
    else setTitle(['login_expired', 'invalid_browser', 'invalid_owner'].includes(code) ? '请重新发起认证' : '暂时无法完成认证');
    message.textContent = code !== 'connection_failed' ? error.message : '连接未完成，请重新认证。如持续出现此问题，请联系学校管理员。';
    card.dataset.tone = accountIssue ? 'warning' : 'error';
    progress(accountIssue ? 2 : stage === 'consume' ? 3 : verified ? 2 : 1);
    form.hidden = true;
    document.getElementById('next-step').hidden = false;
    document.getElementById('next-message').textContent = accountIssue
      ? '请联系学校管理员，核对学号或工号对应的人员档案、登录账号和角色是否已启用。处理后可重新认证。'
      : desktop ? '请回到发起认证的桌面客户端继续操作。' : '可重新发起学校认证，或返回系统使用其他登录方式。';
    document.getElementById('result-actions').hidden = desktop;
    document.getElementById('retry-link')?.removeAttribute('hidden');
    document.getElementById('error-details').hidden = false;
    document.getElementById('error-code').textContent = code;
    document.getElementById('error-stage').textContent = stage;
    const flow = document.getElementById('error-flow');
    const flowId = error.payload?.iam_flow_id || history.state?.iamFlow;
    if (flow && flowId) {
      flow.textContent = flowId;
      flow.parentElement.hidden = false;
    }
    root.removeAttribute('aria-busy');
  }

  function restoreOriginalLogin() {
    const failureStage = document.getElementById('error-stage').textContent;
    if (!['callback_state_used', 'callback_state_consumed', 'callback_login_inactive'].includes(failureStage)) return;
    const flow = document.getElementById('error-flow')?.textContent;
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem(pendingLoginKey)); } catch { return; }
    if (!flow || pending?.flow !== flow || !/^[a-f0-9]{64}$/.test(pending.id) || !(pending.expiresAt > Date.now())) return;
    history.replaceState({ iamCompletion: pending.id, iamFlow: flow }, '', `/api/auth/iam/resume?client=${client}&surface=browser`);
    location.reload();
  }

  function readStatus() {
    return request(`status?session_id=${encodeURIComponent(sessionId)}`);
  }

  async function login(accountId) {
    if (busy) return;
    busy = true;
    button.disabled = true;
    document.getElementById('account-fieldset').disabled = true;
    root.setAttribute('aria-busy', 'true');
    setTitle('正在登录实践管理系统');
    message.textContent = '正在建立登录会话，请稍候';
    progress(3);
    try {
      await request('consume', { session_id: sessionId, account_id: accountId });
    } catch (error) {
      if (error.payload?.error !== 'login_expired') throw error;
      const result = await readStatus();
      if (result.state === 'consuming') {
        scheduleProgress(1000);
        return;
      }
      if (result.state !== 'consumed') throw error;
    }
    location.replace(home);
  }

  function registrationError(code, text, payload) {
    return Object.assign(new Error(text), { code, payload });
  }

  async function registerStep() {
    stage = 'register';
    const pending = new AbortController();
    registrationRequest = pending;
    const timeout = setTimeout(() => pending.abort(), 45000);
    try {
      const response = await fetch('/api/auth/iam/register', {
        method: 'POST', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        referrer: '', referrerPolicy: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }), signal: pending.signal,
      });
      const payload = await response.json();
      if (registrationRequest !== pending) return null;
      if (!response.ok || payload?.code !== 0) {
        throw registrationError(payload?.error || 'temporarily_unavailable', payload?.message || '账号注册服务暂不可用，请稍后重新认证。', payload);
      }
      if (!payload.data?.state) throw registrationError('response_invalid', '账号注册服务返回的状态无效，请重新认证。');
      return payload.data;
    } catch (error) {
      if (registrationRequest !== pending) return null;
      if (pending.signal.aborted) throw registrationError('request_timeout', '账号注册请求超时，请稍后重新认证。');
      if (error instanceof SyntaxError) throw registrationError('response_invalid', '账号注册服务响应无效，请稍后重新认证。');
      throw error;
    } finally {
      clearTimeout(timeout);
      if (registrationRequest === pending) registrationRequest = null;
    }
  }

  function scheduleProgress(delay) {
    clearTimeout(progressTimer);
    retryAt = Date.now() + delay;
    progressTimer = setTimeout(() => {
      retryAt = 0;
      run().catch(failed);
    }, delay);
  }

  async function run() {
    if (root.dataset.phase === 'resume') {
      stage = 'resume';
      if (typeof sessionId !== 'string' || !/^[a-f0-9]{64}$/.test(sessionId)) {
        throw registrationError('login_expired', '当前标签页没有可恢复的认证，请重新发起登录。');
      }
      root.dataset.phase = completionId ? 'complete' : 'register';
    }
    const phase = root.dataset.phase;
    if (phase === 'result') {
      restoreOriginalLogin();
      return;
    }
    if (phase === 'register') {
      const result = await registerStep();
      if (!result) return;
      if (result.state === 'registering') {
        if (!Number.isFinite(result.retry_after) || result.retry_after <= 0) {
          throw registrationError('response_invalid', '账号注册服务返回的等待时间无效，请重新认证。');
        }
        setTitle('账号自动注册中...');
        message.textContent = '正在核对教务档案并开通系统账号，请保留此页面。';
        progress(2);
        scheduleProgress(result.retry_after * 1000);
        return;
      }
      if (desktop) {
        const callback = result.desktop_callback_url;
        const match = typeof callback === 'string' && /^http:\/\/127\.0\.0\.1:([0-9]{4,5})\/_desktop\/iam\/complete\/[a-f0-9]{32}\?ticket=[a-f0-9]{64}$/.exec(callback);
        if (result.state !== 'awaiting_return' || !match || Number(match[1]) < 1024 || Number(match[1]) > 65535) {
          throw registrationError('response_invalid', '桌面认证返回地址无效，请回到原客户端重新认证。');
        }
        root.dataset.phase = 'result';
        setTitle('学校身份已确认');
        message.textContent = '正在返回发起认证的桌面客户端。';
        progress(3);
        location.replace(callback);
        return;
      }
      if (result.surface !== 'browser' || result.state !== 'ready') throw registrationError('response_invalid', '账号注册服务返回的状态无效，请重新认证。');
      setTitle('学校身份已确认');
      if (result.redirect !== true) {
        root.dataset.phase = 'result';
        message.textContent = '请回到发起认证的登录页，选择账号并确认登录。';
        document.getElementById('result-actions').hidden = client !== 'H5';
        return;
      }
      root.dataset.phase = 'complete';
      history.replaceState({ iamCompletion: sessionId, iamFlow: history.state?.iamFlow }, '');
      message.textContent = '正在读取你的系统账号，只有一个可用账号时将自动登录。';
    }
    root.setAttribute('aria-busy', 'true');
    if (phase === 'start') {
      const result = await request('create', { client, redirect: true });
      const url = new URL(result.authorization_url);
      if (url.origin !== location.origin || url.pathname !== '/api/auth/iam/start') throw new Error('invalid_authorization_url');
      try {
        sessionStorage.setItem(pendingLoginKey, JSON.stringify({
          id: result.session_id, flow: result.iam_flow_id, expiresAt: Date.now() + result.expires_in * 1000,
        }));
      } catch { /* 首次认证仍可通过正常回调完成。 */ }
      location.replace(url.href);
      return;
    }
    const result = await readStatus();
    if (result.phase === 'register') {
      root.dataset.phase = 'register';
      history.replaceState({ iamRegistration: sessionId, iamFlow: history.state?.iamFlow }, '');
      setTitle('账号自动注册中...');
      message.textContent = '正在核对教务档案并开通系统账号，请保留此页面。';
      progress(2);
      return run();
    }
    if (['pending', 'authorizing', 'verifying', 'consuming'].includes(result.state) && result.expires_in > 0) {
      const consuming = result.state === 'consuming';
      setTitle(consuming ? '正在登录实践管理系统' : '正在核对学校身份');
      message.textContent = consuming ? '正在建立登录会话，请稍候' : '正在等待本次学校认证的结果，请稍候。';
      progress(consuming ? 3 : 1);
      scheduleProgress(Math.min(1000, result.expires_in * 1000));
      return;
    }
    if (result.state === 'consumed') {
      location.replace(home);
      return;
    }
    if (result.state !== 'ready' || !result.accounts?.length) {
      throw Object.assign(new Error(result.message || '本次认证已过期或已使用，请重新认证'), {
        code: result.error || (result.state === 'ready' ? 'account_missing' : 'login_expired'),
      });
    }
    progress(2);
    if (result.accounts.length === 1) {
      await login(result.accounts[0].id);
      return;
    }
    setTitle('选择要进入的系统账号');
    message.textContent = '你的学校身份已关联多个系统账号，请选择本次使用的身份';
    const list = document.getElementById('account-list');
    for (const account of result.accounts) {
      const label = document.createElement('label');
      label.className = 'account';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'account_id';
      input.value = account.id;
      input.required = true;
      const avatar = document.createElement('span');
      avatar.className = 'account-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = (account.role_name || account.name || '账').slice(0, 1);
      const text = document.createElement('span');
      text.className = 'account-content';
      const role = document.createElement('strong');
      role.textContent = account.role_name || '系统账号';
      const name = document.createElement('span');
      name.className = 'account-name';
      name.textContent = account.name || account.login_name;
      const detail = document.createElement('small');
      detail.textContent = `账号：${account.login_name}`;
      text.append(role, name, detail);
      label.append(avatar, text, input);
      list.append(label);
    }
    form.hidden = false;
    root.removeAttribute('aria-busy');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    login(Number(new FormData(form).get('account_id'))).catch(failed);
  });
  document.getElementById('copy-diagnostics').addEventListener('click', async () => {
    const details = [...document.querySelectorAll('.diagnostics dl div:not([hidden])')]
      .map(row => `${row.querySelector('dt').textContent}：${row.querySelector('dd').textContent}`).join('\n');
    const toast = document.getElementById('copy-status');
    try {
      await navigator.clipboard.writeText(`统一身份认证\n${details}`);
      toast.textContent = '排查信息已复制';
    } catch { toast.textContent = '复制失败，请手动选择问题详情并复制'; }
    clearTimeout(toastTimer);
    toast.classList.add('is-visible');
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400);
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(toastTimer);
    clearTimeout(progressTimer);
    registrationRequest?.abort();
    registrationRequest = null;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && (root.dataset.phase === 'register' || retryAt)) {
      scheduleProgress(Math.max(0, retryAt - Date.now()));
    }
  });
  run().catch(failed);
})();

import { computed, onBeforeUnmount, ref, watch } from 'vue';

export function useMobileBinding(props, emit, sendMobileCode, verifyMobile) {
  const mobile = ref(props.mobile);
  const code = ref('');
  const pending = ref('');
  const message = ref('');
  const remaining = ref(0);
  const busy = computed(() => Boolean(pending.value));
  const validMobile = computed(() => /^1\d{10}$/.test(mobile.value));
  const canSend = computed(() => !busy.value && validMobile.value && !remaining.value);
  const canVerify = computed(() => !busy.value && validMobile.value && /^\d{6}$/.test(code.value));
  const mobileStatus = computed(() => {
    if (!props.mobile) return '尚未绑定';
    return props.verified ? '已验证' : '待验证';
  });
  let timer;

  watch(() => props.mobile, value => { mobile.value = value; });
  watch(mobile, () => { code.value = ''; message.value = ''; });
  onBeforeUnmount(() => clearInterval(timer));

  function countdown(seconds) {
    clearInterval(timer);
    remaining.value = seconds;
    if (!seconds) return;
    const until = Date.now() + seconds * 1000;
    timer = setInterval(() => {
      remaining.value = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (!remaining.value) clearInterval(timer);
    }, 1000);
  }

  async function send() {
    if (!canSend.value) return;
    pending.value = 'send';
    message.value = '';
    try {
      const data = await sendMobileCode({ mobile: mobile.value });
      code.value = '';
      countdown(data.retry_after || 60);
      message.value = `短信平台已受理，请在 ${Math.ceil(data.expires_in / 60)} 分钟内输入 ${data.mobile} 收到的验证码。`;
    } catch (error) {
      countdown(error.payload?.data?.retry_after || 0);
      message.value = error.message;
    } finally { pending.value = ''; }
  }

  async function verify() {
    if (!canVerify.value) return;
    pending.value = 'verify';
    message.value = '';
    try {
      const data = await verifyMobile({ mobile: mobile.value, sms_code: code.value });
      code.value = '';
      countdown(0);
      message.value = '手机号已验证并绑定';
      emit('verified', data);
    } catch (error) { message.value = error.message; }
    finally { pending.value = ''; }
  }

  return { mobile, mobileStatus, code, pending, busy, message, remaining, canSend, canVerify, send, verify };
}

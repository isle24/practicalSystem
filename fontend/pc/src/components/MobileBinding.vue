<template>
  <div class="mobile-binding">
    <label class="mobile-binding-field">
      <FormFieldLabel :required="true" help="填写 11 位手机号，验证通过后立即绑定。">绑定手机号</FormFieldLabel>
      <el-input v-model="mobile" inputmode="tel" autocomplete="tel" maxlength="11" placeholder="请输入手机号" :disabled="busy" />
    </label>
    <div class="mobile-code-row">
      <label class="mobile-code-field">
        <FormFieldLabel :required="true" help="填写短信中的 6 位数字，5 分钟内有效。">验证码</FormFieldLabel>
        <el-input v-model="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="请输入验证码" :disabled="busy" />
      </label>
      <el-button :disabled="!canSend" :loading="pending === 'send'" @click="send">{{ remaining ? `${remaining}s` : '获取验证码' }}</el-button>
      <el-button type="primary" :disabled="!canVerify" :loading="pending === 'verify'" @click="verify">验证绑定</el-button>
    </div>
    <small role="status">{{ message || (mobile === props.mobile ? mobileStatus : '新号码验证通过后生效') }}</small>
  </div>
</template>

<script setup>
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { useMobileBinding } from '../../../shared/useMobileBinding';
import { sendMobileCode, verifyMobile } from '../api/system';

const props = defineProps({
  mobile: { type: String, default: '' },
  verified: Boolean,
});
const emit = defineEmits(['verified']);
const { mobile, mobileStatus, code, pending, busy, message, remaining, canSend, canVerify, send, verify } =
  useMobileBinding(props, emit, sendMobileCode, verifyMobile);
</script>

<style scoped>
.mobile-binding { display: grid; gap: 10px; min-width: 0; }
.mobile-code-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
.mobile-binding-field, .mobile-code-field { display: grid; gap: 6px; min-width: 0; }
.mobile-code-field { flex: 1 1 160px; }
.mobile-code-row > .el-button { margin: 0; }
.mobile-binding small { color: var(--muted); line-height: 1.5; }
</style>

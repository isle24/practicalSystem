<template>
  <section class="login-rule">
    <header>
      <div><strong>网页表单登录</strong><p>仅配置网页上的控件。使用者在自己的设备上设置账号和密码。</p></div>
      <el-switch aria-label="配置网页表单登录" :model-value="!!model" @change="toggle" />
    </header>
    <template v-if="model">
      <div class="rule-fields">
        <label class="full">
          <FormFieldLabel :required="true" help="登录表单所在的同站路径，以 / 开头，不含域名和查询参数">登录路径</FormFieldLabel>
          <el-input v-model.trim="model.path" maxlength="240" placeholder="/login" />
        </label>
        <label v-for="field in fields" :key="field.key">
          <FormFieldLabel :required="field.required" :help="field.help">{{ field.label }}</FormFieldLabel>
          <el-input v-model.trim="model[field.key]" maxlength="81" :placeholder="field.example" autocomplete="off" />
        </label>
        <label>
          <FormFieldLabel :required="false" help="关闭后只填入账号密码。出现验证码时始终由用户填写和提交。">无验证码时提交</FormFieldLabel>
          <el-switch v-model="model.auto_submit" />
        </label>
      </div>
      <p>控件可填字段 name、#ID 或 .类名，必须能唯一定位。请勿填写个人信息、密码或脚本。</p>
      <div class="public-fields">
        <header><strong>附加选项</strong><el-button size="small" :disabled="model.fields.length >= 8" @click="model.fields.push({ key: '', value: '' })">添加选项</el-button></header>
        <p>选填，最多 8 项。用于角色等公开的文本框或下拉框，所有使用者都可见。</p>
        <div v-for="(option, index) in model.fields" :key="index" class="rule-pair">
          <label><FormFieldLabel required help="填写网页表单的 name">字段名</FormFieldLabel><el-input v-model.trim="option.key" placeholder="role" maxlength="80" /></label>
          <label><FormFieldLabel required help="最多 80 个字符的公开选项值">选项值</FormFieldLabel><el-input v-model="option.value" placeholder="teacher" maxlength="80" /></label>
          <el-button text type="danger" @click="model.fields.splice(index, 1)">移除</el-button>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup>
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
const model = defineModel({ type: Object });
const props = defineProps({ url: String });
const emit = defineEmits(['enabled']);
const fields = [
  { key: 'user_field', label: '账号输入框', example: '#user_name', required: true, help: '用户名、工号或邮箱输入框' },
  { key: 'password_field', label: '密码输入框', example: '#password', required: true, help: '须是密码类型的输入框' },
  { key: 'submit_field', label: '登录按钮', example: '#login', required: true, help: '同一登录表单内的按钮' },
  { key: 'captcha_field', label: '验证码控件', example: '#verify_code', required: false, help: '可填输入框、图片或验证组件的标识' },
  { key: 'logged_in', label: '已登录标识', example: '#user-menu', required: false, help: '已登录时才可见的元素，出现时不填表单' },
];
function toggle(value) {
  if (!value) { model.value = undefined; return; }
  let path = '/login';
  try { path = new URL(props.url).pathname; } catch { /* 网址尚未填写 */ }
  model.value = { path, user_field: '', password_field: '', submit_field: '', captcha_field: '', logged_in: '', auto_submit: true, fields: [] };
  emit('enabled');
}
</script>

<style scoped>
.login-rule{margin:0 24px 20px;padding:16px;border:1px solid var(--el-border-color-light);border-radius:16px;background:var(--el-fill-color-extra-light);color:var(--el-text-color-primary);font-size:14px}
.login-rule header,.rule-pair{display:flex;align-items:center;justify-content:space-between;gap:12px}
.login-rule p{font-size:13px;line-height:1.65;margin:4px 0 0;color:var(--el-text-color-secondary)}
.rule-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:16px;margin:18px 0 12px}
.rule-fields .full{grid-column:1/-1}
.login-rule label{min-width:0;display:flex;align-items:stretch;flex-direction:column;gap:7px}
.public-fields{margin-top:16px;border-top:1px solid var(--el-border-color-light);padding-top:12px}
.rule-pair{margin-top:10px;align-items:end}.rule-pair label{flex:1}
</style>

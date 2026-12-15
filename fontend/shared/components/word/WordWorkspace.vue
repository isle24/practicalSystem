<template>
  <Teleport to="body">
    <section ref="screen" class="wp-workspace" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" @keydown.esc.stop.prevent="emit('close')">
      <div class="wp-head">
        <div class="wp-headingbar"><BookOpen :size="23" /><strong>{{ title }}</strong><small v-if="status">{{ status }}</small></div>
        <nav><slot name="tabs" /></nav>
        <div class="wp-actions"><slot name="actions" /><button aria-label="关闭" title="关闭" @click="emit('close')"><X :size="19" /></button></div>
      </div>
      <div v-if="error || message" class="wp-message" :class="{error}" role="status">{{ error || message }}</div>
      <div class="wp-main">
        <button v-if="compact && drawer" class="wp-dim" aria-label="返回文档" @click="drawer=''" />
        <aside v-if="!compact || drawer==='left'" class="wp-side wp-left"><slot name="left" /></aside>
        <div class="wp-center"><slot /></div>
        <aside v-if="!compact || drawer==='right'" class="wp-side wp-right"><slot name="right" /></aside>
      </div>
      <nav v-if="compact" class="wp-mobile">
        <button @click="drawer=drawer==='left'?'':'left'"><PanelLeft :size="16" />目录</button><slot name="mobile" />
        <button @click="drawer=drawer==='right'?'':'right'"><PanelRight :size="16" />{{ rightName }}</button>
      </nav>
      <slot name="overlay" />
    </section>
  </Teleport>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { BookOpen, PanelLeft, PanelRight, X } from '@lucide/vue';
defineProps({ title:String, status:String, error:String, message:String, compact:Boolean, rightName:{type:String,default:'填写检查'} });
const emit=defineEmits(['close']);
const drawer=ref(''), screen=ref(null);
let previous, overflow;
onMounted(()=>{
  previous=document.activeElement;
  overflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  screen.value.focus();
});
onBeforeUnmount(()=>{
  document.body.style.overflow=overflow;
  previous?.focus?.();
});
defineExpose({ hide:()=>{ drawer.value=''; } });
</script>

<style>
.wp-workspace { position:fixed; inset:var(--desktop-top-inset,0px) 0 0; padding-top:env(safe-area-inset-top); padding-bottom:env(safe-area-inset-bottom); z-index:18000; display:flex; flex-direction:column; font:14px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; background:#f6f8fc; color:#1c2b42; outline:none; color-scheme:light; --blue:#1c60de; --muted:#60728e; --line:#dce4ef; }
.wp-workspace *, .wp-workspace { box-sizing:border-box; }
.wp-workspace :is(p,figure,h3,h4) { margin:0; }
.wp-workspace button { border:1px solid transparent; background:transparent; color:#415571; display:inline-flex; align-items:center; justify-content:center; gap:6px; font:inherit; cursor:pointer; border-radius:6px; padding:6px 10px; white-space:nowrap; }
.wp-workspace button.chosen,.wp-workspace button:not(:disabled):hover { color:var(--blue); background:#e7f0ff; }
.wp-workspace button:disabled { opacity:.4; cursor:default; }
.wp-workspace button.border { border-color:#cbd7e7; background:white; color:#1c2b42; }
.wp-workspace button.primary { color:white; background:var(--blue); }
.wp-workspace button.primary:hover:not(:disabled) { background:#134cb7; color:white; }
.wp-workspace :is(input,select,textarea) { font:inherit; color:inherit; }
.wp-workspace .ctrl { display:block; min-width:0; width:100%; border:1px solid #cbd7e7; padding:7px 9px; border-radius:5px; background:white; }
.wp-workspace .ctrl:focus { outline:2px solid #c5dbff; border-color:#387ffa; }
.wp-head,.wp-headingbar,.wp-actions,.wp-head nav,.wp-mobile { display:flex; align-items:center; gap:8px; }
.wp-head { min-height:64px; padding:0 18px 0 24px; justify-content:space-between; }
.wp-headingbar { font-size:16px; min-width:0; }
.wp-headingbar svg { color:var(--blue); flex:none; }
.wp-headingbar small { background:#e7edf5; border-radius:4px; padding:3px 7px; font-size:12px; color:#506482; }
.wp-head nav { align-self:stretch; }
.wp-head nav button { height:100%; border-radius:0; border-bottom:3px solid transparent; padding:4px 12px 0; }
.wp-head nav button.current { color:var(--blue); border-bottom-color:var(--blue); font-weight:600; }
.wp-actions { gap:6px; }
.wp-message { background:#e4f3ed; text-align:center; color:#11654c; font-size:13px; padding:6px; }
.wp-message.error { color:#a5362d; background:#ffefed; }
.wp-main { display:flex; min-height:0; flex:1; position:relative; }
.wp-center { flex:1; display:flex; flex-direction:column; min-width:0; border:1px solid var(--line); border-bottom:0; border-top-left-radius:12px; background:white; overflow:hidden; }
.wp-side { flex:none; padding:16px; overflow:auto; overscroll-behavior:contain; font-size:13px; }
.wp-left { width:clamp(204px,17.4vw,280px); }
.wp-right { width:clamp(246px,19.5vw,320px); background:white; border-top:1px solid var(--line); padding:20px; }
.wp-side h3 { font-size:15px; display:flex; justify-content:space-between; align-items:center; margin:0 0 13px; }
.wp-side h3 small { color:var(--muted); font-weight:400; }
.wp-side section+section { border-top:1px solid var(--line); padding-top:18px; margin-top:18px; }
.wp-side strong { display:block; margin:5px 0; }
.wp-side p,.wp-note { color:var(--muted); font-size:13px; margin:6px 0; overflow-wrap:anywhere; }
.wp-note { padding:12px; background:#f3f6fb; border-radius:8px; }
.wp-side .row { width:100%; padding:9px 6px; text-align:left; justify-content:flex-start; gap:8px; white-space:normal; }
.wp-side .row svg { flex:none; }
.wp-side .row.sub { padding-left:22px; font-size:12px; }
.wp-side .row.chosen { font-weight:600; }
.wp-side .link { padding:6px 3px; color:var(--blue); }
.wp-mobile { justify-content:space-around; background:white; border-top:1px solid var(--line); gap:2px; font-size:13px; min-height:44px; }
.wp-dim { position:absolute; inset:0; z-index:4; background:#20355066!important; }
.wp-workspace .wp-modal { position:absolute; inset:0; display:grid; place-items:center; background:#14243b59; z-index:9; }
.wp-modal>section { background:white; border-radius:12px; padding:24px; max-height:90%; overflow:auto; width:min(460px,95%); box-shadow:0 15px 80px #14243b33; }
.wp-modal footer { display:flex; justify-content:flex-end; gap:10px; margin-top:18px; }
@media(max-width:1050px) {
  .wp-head { flex-wrap:wrap; padding:7px 10px 0; min-height:0; gap:2px; }
  .wp-head nav { order:3; width:100%; height:40px; justify-content:center; }
  .wp-side { position:absolute; inset:0 auto 0 0; z-index:5; background:white; width:min(86%,315px); }
  .wp-right { inset:0 0 0 auto; }
  .wp-center { border-radius:0; }
}
@media(max-width:640px) {
  .wp-headingbar { font-size:14px; gap:5px; }
  .wp-headingbar svg,.wp-headingbar small,.wp-actions button svg:not([data-lucide=x]),.wp-wide { display:none; }
  .wp-actions button:last-child svg { display:block!important; }
  .wp-head button { padding:6px; font-size:13px; }
  .wp-head nav button { font-size:13px; padding:4px 6px 0; }
  .wp-actions { gap:2px; }
  .wp-actions button:empty { display:none; }
  .wp-mobile button { padding:4px; }
  .wp-workspace .ctrl { font-size:16px; }
}
</style>

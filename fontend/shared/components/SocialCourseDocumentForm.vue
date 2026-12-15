<template>
  <WordWorkspace ref="screen" :title="$slots.review?'成果材料验收':title" :compact="compact" :right-name="$slots.review?'验收意见':'填写检查'" :status="status" :error="error" :message="busy?'正在处理…':notice" @close="close">
    <template v-if="!legacy" #tabs>
      <button v-for="[id,label,icon] in tabs" :key="id" :class="{current:mode===id}" @click="switchMode(id)"><component :is="icon" :size="16"/>{{ label }}</button>
    </template>
    <template #actions>
      <template v-if="record?.editable && !material">
        <button class="border" :disabled="busy" @click="save(false)"><Save :size="16"/>保存草稿</button>
        <button class="primary" :disabled="busy" @click="submit">{{ report?'提交审核':'提交定稿' }}</button>
      </template>
      <button v-if="exportable" class="border wp-wide" :disabled="exporting || busy || dirty" @click="exportWord">{{ legacy?'导出旧资料汇编':'导出至下载中心' }}</button>
    </template>
    <template #left>
      <div v-if="legacy" class="wp-note">历史提交件<br>{{ record.project_title }}</div>
      <template v-else-if="layout">
        <h3>文档目录 <small>{{ layout.name.split(' · ')[0] }}</small></h3>
        <button v-for="(label,n) in front" v-show="mode!=='direct' || !n" :key="n" class="row" :class="{chosen:page===n}" @click="goFront(n)">
          <component :is="n===0?BookOpen:n===1?FileText:List" :size="16"/>{{ label }}
        </button>
        <template v-for="(b,i) in layout.blocks" :key="i">
          <button v-if="b.key || b.level" class="row" :class="{sub:b.level===3 || !b.level, chosen:page>=front.length && active===i}" @click="jump(i)">
            {{ b.key==='title'?'报告题目':b.title }}
          </button>
        </template>
        <div class="wp-note">{{ record.project_title || target.project_title }}<br>{{ record.teacher_name || record.cover?.student || target.teacher_name }}</div>
      </template>
    </template>
    <div v-if="!layout" class="wp-note"><button v-if="error" @click="load">重新读取</button><span v-else>正在读取课程资料…</span></div>
    <div v-else-if="legacy" class="doc-direct">
      <div class="doc-inner">
        <h3>{{ form.title || '旧版实践报告' }}</h3>
        <p class="wp-note">历史材料保留原文与附件。需要补交的分项请从「其他材料」办理。{{ exportable?'旧资料汇编从下载中心领取。':'' }}</p>
        <SocialMaterialEditor :text="record.legacy_content" :attachments="record.attachments" readonly />
      </div>
    </div>
    <template v-else>
      <template v-if="mode==='direct'">
        <div class="doc-bar">
          <WordTools v-if="editable" :input="input" />
          <button v-if="report && editable" @click="switchMode('rich')"><SquarePen :size="16"/>图文编辑</button>
        </div>
        <div ref="direct" class="doc-direct">
          <div class="doc-inner">
            <section data-index="-1">
              <h3>{{ front[0] }}</h3>
              <dl>
                <div v-for="[key,label] in identity" :key="key"><dt>{{ label }} · 系统带入</dt><dd>{{ record.cover?.[key] || '—' }}</dd></div>
              </dl>
              <div class="doc-fields">
                <label v-for="[key,label,type] in coverFields" :key="key">{{ label }} · {{ fixed(key)?'系统带入':'选填' }}
                  <output v-if="fixed(key)" class="ctrl">{{ key==='practice_method'?reportPracticeMethods[record.cover[key]]:record.cover[key] }}</output>
                  <select v-else-if="key==='practice_method'" v-model="form[key]" :disabled="!editable" class="ctrl"><option value="">请选择</option><option v-for="(text,value) in reportPracticeMethods" :key="value" :value="value">{{ text }}</option></select>
                  <select v-else-if="key==='activity_type'" v-model="form[key]" :disabled="!editable" class="ctrl"><option value="">请选择</option><option v-for="item in practiceActivityTypes" :key="item">{{ item }}</option></select>
                  <input v-else v-model="form[key]" :disabled="!editable" :type="type" class="ctrl">
                </label>
              </div>
            </section>
            <section v-for="(b,i) in layout.blocks" :key="i" :data-index="i" @focusin="select(i)">
              <h3 v-if="!b.key">{{ b.title }}</h3>
              <template v-else>
                <strong>{{ b.key==='title'?'报告题目':b.title }} <small>{{ rule(b.key) }}</small></strong>
                <input v-if="b.key==='title'" v-model="form.title" class="ctrl" aria-label="报告题目" :disabled="!editable" maxlength="180" placeholder="最多 180 字">
                <WordText v-else class="ctrl doc-text" :value="form[b.key]" :paragraphs="form.rich[b.key]" :editable="editable"
                  :label="b.title" :required="required.includes(b.key)" hint="在此输入正文" @focus="input=$event" @change="update(b.key,$event)" />
                <template v-if="b.images">
                  <SocialPaperFigures :section="b.key" :attachments="attachments" :figures="form.figures" :editable="editable" @open="openFile" />
                  <button v-if="editable" @click="choose(false,b.key)">插入照片</button>
                  <button v-if="editable" @click="choose(true,b.key)">插入证明</button>
                </template>
              </template>
            </section>
          </div>
        </div>
      </template>
      <SocialPaper v-else ref="paper" :layout="layout" :record="record" :values="form" :active="active" :editable="writing" :required="required"
        :compact="compact" :mark="writing && mark" @select="select" @page="setPage" @focus="input=$event" @edit="mobileKey=$event"
        @change="update" @cover="(key,value)=>form[key]=value">
        <template #actions>
          <label v-if="writing" class="doc-mark"><input v-model="mark" type="checkbox">填写区</label>
          <button v-if="writing && !compact" :class="{chosen:mode==='rich'}" @click="switchMode(mode==='rich'?'word':'rich')"><SquarePen :size="15"/>{{ mode==='rich'?'完成编辑':'图文编辑' }}</button>
          <template v-if="writing && report && !compact">
            <button @click="choose(false)"><ImagePlus :size="16"/>插入照片</button>
            <button @click="choose(true)"><FileBadge :size="16"/>插入证明</button>
          </template>
        </template>
        <template #tools><div v-if="writing && mode==='rich' && !compact" class="doc-bar"><WordTools :input="input"/><small>选中正文后排版</small></div></template>
        <template #extra="{block}">
          <SocialPaperFigures v-if="block.images" :section="block.key" :attachments="attachments" :figures="form.figures" :editable="writing" @open="openFile"/>
        </template>
      </SocialPaper>
    </template>
    <template #right>
      <template v-if="layout">
        <slot name="review" />
        <section v-if="checks.length && !legacy">
          <h3>{{ report?'整份材料':'提交' }}必填项 <small>{{ completed }} / {{ checks.length }} 项</small></h3>
          <div class="doc-progress"><i v-for="(c,i) in checks" :key="i" :class="{done:c.done}"/></div>
          <button v-for="c in checks" :key="c.label" class="row" @click="goKey(c.key)">
            <CircleCheck v-if="c.done" color="#138466" :size="16"/><CircleDashed v-else color="#c97112" :size="16"/>
            {{ c.label }}<small v-if="!c.done" class="missing">待填写</small>
          </button>
        </section>
        <section v-if="!legacy">
          <h3>{{ page<front.length?front[page]:labels[current?.key] || current?.title }} <small v-if="record.editable && page>=front.length && current?.key">{{ rule(current.key) }}</small></h3>
          <p v-if="page===0 && record.editable">{{ report?'姓名、学号、已审核成绩和已有项目信息由系统带入，蓝色区域选填。':kind==='summary'?'封面由系统带入，落款日期选填。':'课程、教师及学期信息由系统带入。' }}</p>
          <p v-else-if="page===1 && report">学校原件在封面背面留空，下一页为目录。</p>
          <p v-else-if="current?.key">{{ current.key==='title'?'题目最多 180 字。':'本栏已填 '+(form[current.key]?.trim().length || 0)+' 字。' }}</p>
          <p v-if="kind==='summary'">原件要求正文不少于 2000 字，已填 {{ wordCount }} 字。</p>
          <p v-if="record.status==='modify'" class="missing">已退回，请根据审核意见修改后重新提交。{{ record.review_comment }}</p>
          <p v-if="record.legacy_content">原材料正文保留在记录中。{{ record.legacy_content }}</p>
        </section>
        <section v-if="report">
          <h3>照片与证明 <small>{{ photos.length }} 张照片 · {{ proofs.length }} 份证明</small></h3>
          <button v-for="file in attachments" :key="file.id" class="row doc-file" @click="openFile(file.id)">
            <img v-if="file.url" :src="file.url" alt=""><FileText v-else :size="20"/>
            <span>{{ file.name }}<small>{{ file.proof?'实践证明':file.figure?'实践照片':'原附件' }} · {{ labels[file.section] }}</small></span>
          </button>
          <template v-if="editable">
            <button class="link" @click="choose(false)">＋ 插入照片</button>
            <button class="link" @click="choose(true)">＋ 插入证明</button>
            <p>照片支持 JPG、PNG、GIF、WebP。证明也可上传 PDF，Word 列出文件名，原件随材料保留。图注选填。</p>
          </template>
          <div v-if="!record.report_form?.proof_ids && ['wait','accept'].includes(record.status)" class="wp-note">当前为旧版报告。待补交的照片和证明，请从「成果材料」的「其他材料」进入。</div>
          <div v-else class="wp-note">报告、照片和证明整份提交，由指导教师一次验收。安全材料另行提交。</div>
        </section>
        <button v-if="exportable && compact" class="border" :disabled="busy || exporting || dirty" @click="exportWord">导出 Word 至下载中心</button>
      </template>
    </template>
    <template #mobile>
      <template v-if="report && writing">
        <button @click="choose(false)"><ImagePlus :size="16"/>照片</button><button @click="choose(true)"><FileBadge :size="16"/>证明</button>
      </template>
      <span v-else>{{ status }}</span>
    </template>
    <template #overlay>
      <input ref="picker" type="file" hidden multiple :accept="accept" @change="uploadFiles">
      <div v-if="mobileKey" class="wp-modal mobile-writing" @click.self="mobileKey=''">
        <section>
          <div class="doc-line"><strong>{{ labels[mobileKey] }} · {{ rule(mobileKey) }}</strong><button class="primary" @click="mobileKey=''">完成</button></div>
          <input v-if="mobileKey==='title'" v-model="form.title" class="ctrl" aria-label="报告题目" maxlength="180" placeholder="最多 180 字">
          <template v-else>
            <WordTools :input="input"/>
            <WordText :key="mobileKey" class="ctrl doc-text" :value="form[mobileKey]" :paragraphs="form.rich[mobileKey]" :label="labels[mobileKey]" editable
              @focus="input=$event" @change="update(mobileKey,$event)" />
            <template v-if="current?.images"><button @click="choose(false,mobileKey)">插入照片</button><button @click="choose(true,mobileKey)">插入证明</button></template>
          </template>
        </section>
      </div>
      <div v-if="fileInfo" class="wp-modal" @click.self="fileId=0">
        <section class="doc-inspector">
          <h3>{{ fileInfo.proof?'实践证明':fileInfo.figure?'实践照片':'原附件' }}</h3>
          <div>{{ fileInfo.name }} <FilePreviewButton :file="fileInfo.source" /></div>
          <img v-if="fileInfo.url" :src="fileInfo.url" :alt="fileInfo.name">
          <template v-if="editable && fileInfo.figure">
            <label>放置栏目 · 必填<select v-model="fileInfo.figure.section" class="ctrl"><option v-for="b in sections" :key="b.key" :value="b.key">{{ b.title }}</option></select></label>
            <label>图注 · 选填，最多 180 字<input v-model="fileInfo.figure.caption" class="ctrl" maxlength="180"></label>
            <label>图片大小 · 默认 100%<select v-model="fileInfo.figure.width" class="ctrl"><option v-for="s in [50,75,100]" :key="s" :value="s">{{ s }}%</option></select></label>
            <div><button :disabled="!sibling(-1)" @click="move(-1)">上移</button><button :disabled="!sibling(1)" @click="move(1)">下移</button></div>
          </template>
          <footer><button v-if="editable && (fileInfo.proof || fileInfo.figure)" @click="remove(fileId);fileId=0">移出材料</button>
            <button class="primary" @click="goKey(fileInfo.section); fileId=0">{{ editable?'完成':'定位原文' }}</button></footer>
        </section>
      </div>
      <div v-if="confirming" class="wp-modal">
        <section>
          <h3>{{ report?'确认整份提交':'确认提交定稿' }}</h3>
          <p class="wp-note">{{ record.project_title || target.project_title }}　{{ form.title || title }}</p>
          <p v-if="report">本次提交包含一份报告、{{ photos.length }} 张实践照片和 {{ proofs.length }} 份证明。提交后由教师整份审核，退回后可修改并重新提交。</p>
          <p v-else>定稿后可从下载中心领取 Word 文件。{{ kind==='summary'?'当前正文 '+wordCount+' 字。':'' }}</p>
          <footer><button @click="confirming=false">继续检查</button><button class="primary" @click="confirming=false;save(true)">确认提交</button></footer>
        </section>
      </div>
    </template>
  </WordWorkspace>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { BookOpen, CircleCheck, CircleDashed, Eye, FileBadge, FileText, ImagePlus, List, Save, SquarePen } from '@lucide/vue';
import { practiceActivityTypes, reportIdentityFields, reportPracticeMethods } from '../socialPracticeDocuments';
import { useSocialDocument } from '../useSocialDocument';
import WordWorkspace from './word/WordWorkspace.vue';
import WordText from './word/WordText.vue';
import WordTools from './word/WordTools.vue';
import SocialPaper from './SocialPaper.vue';
import SocialMaterialEditor from './SocialMaterialEditor.vue';
import SocialPaperFigures from './SocialPaperFigures.vue';
import FilePreviewButton from './FilePreviewButton.vue';

const props = defineProps({ target:Object, request:Function, upload:Function, exporting:Boolean, material:Object });
const emit = defineEmits(['export','saved','busy','close']);
const { kind, report, record, form, busy, error, notice, layout, editable, required, dirty, status, legacy, exportable, exportWord,
  labels, sections, coverFields, fixed, wordCount, attachments, photos, proofs, checks, update, load, addFiles, remove, save } = useSocialDocument(props,emit);
const media = window.matchMedia('(max-width:1050px)');
const compact = ref(media.matches);
function resize() { compact.value = media.matches; }
media.addEventListener('change',resize);
onBeforeUnmount(()=>media.removeEventListener('change',resize));
const screen=ref(null), paper=ref(null), direct=ref(null), input=shallowRef(null), picker=ref(null);
const mode=ref(props.material?'preview':'word'), mark=ref(true), page=ref(0), active=ref(-1), mobileKey=ref('');
const confirming=ref(false), fileId=ref(0), proof=ref(false), destination=ref('');
const title={report:'学生课程报告',syllabus:'课程教学大纲',summary:'课程总结'}[kind];
const front=report?['报告封面','封面背页','目录']:['封面'];
const identity=report?reportIdentityFields:kind==='summary'?[['department','学院'],['teacher','指导教师'],['majors','专业'],['count','指导人数'],['term','学年学期']]:[['course_code','课程代码'],['credit_hours','学分 / 学时'],['term','学期'],['organizer','开课单位'],['grade','年级'],['teacher','撰写人']];
const current=computed(()=>layout.value?.blocks[active.value]);
const completed=computed(()=>checks.value.filter(c=>c.done).length);
const fileInfo=computed(()=>attachments.value.find(file=>file.id===fileId.value));
const writing=computed(()=>editable.value && mode.value!=='preview');
const tabs=computed(()=>[
  ['direct',record.value?.editable?'直接录入':'查看正文',List],
  ...(record.value?.editable ? [[mode.value==='rich'?'rich':'word',mode.value==='rich'?'图文编辑':'Word 填写',SquarePen]] : []),
  ['preview','版式预览',Eye],
]);
const accept=computed(()=>'image/jpeg,image/png,image/gif,image/webp'+(proof.value?',application/pdf':''));
const rule=key=>required.value.includes(key)?'提交时必填':'选填';
watch(record,data=>{ if(!data?.editable) mode.value='preview'; });
watch(mobileKey,async key=>{
  if(!key) return;
  await nextTick();
  document.querySelector('.mobile-writing [contenteditable],.mobile-writing input')?.focus();
});
function close(){
  if(busy.value) return;
  if(fileId.value || mobileKey.value || confirming.value) {
    fileId.value=0; mobileKey.value=''; confirming.value=false; return;
  }
  if(!dirty.value || window.confirm('修改尚未保存，确定关闭并放弃本次修改？')) emit('close');
}
function setPage(n,first,keep) {
  page.value=n;
  if(n<front.length) active.value=-1;
  else if(!keep && first>=0) active.value=first;
}
function select(i) {
  active.value=i;
  if(mode.value==='direct') page.value=front.length;
}
function goFront(n){
  screen.value.hide();
  setPage(n);
  if(mode.value==='direct') direct.value.scrollTop=0;
  else paper.value?.show(n);
}
async function jump(i) {
  screen.value.hide();
  select(i);
  if(mode.value==='direct') {
    const el=direct.value.querySelector('[data-index="'+i+'"]');
    if(el) {
      direct.value.scrollTop+=el.getBoundingClientRect().top-direct.value.getBoundingClientRect().top-14;
      el.querySelector('input,[contenteditable]')?.focus({preventScroll:true});
    }
  } else await paper.value?.jump(i);
}
function goKey(key){ return jump(layout.value.blocks.findIndex(b=>b.key===key)); }
async function switchMode(id) {
  const index=active.value, n=page.value;
  mode.value=id;
  await nextTick();
  if(id==='rich' && !current.value?.key) return goKey(report?'activities':required.value[0]);
  if(n<front.length) goFront(id==='direct'?0:n);
  else if(index>=0) await jump(index);
  else paper.value?.show(n);
}
function submit() {
  const missing=checks.value.find(c=>!c.done);
  if(missing) {
    error.value='提交前请补充'+missing.label;
    if(mode.value==='preview') mode.value='word';
    goKey(missing.key);
    return;
  }
  error.value=''; confirming.value=true;
}
async function choose(isProof,key) {
  proof.value=isProof;
  destination.value=key || (isProof?'evidence':current.value?.images?current.value.key:'activities');
  await nextTick();
  picker.value.click();
}
async function uploadFiles() {
  mobileKey.value='';
  await addFiles(picker.value,proof.value,destination.value);
  if(!error.value) await goKey(destination.value);
}
function openFile(id) {
  screen.value.hide();
  fileId.value=id;
  const f=fileInfo.value?.figure;
  if(f && !f.width && editable.value) f.width=100;
}
function sibling(step) {
  const item=fileInfo.value.figure;
  const same=form.value.figures.filter(f=>f.section===item.section);
  return same[same.indexOf(item)+step];
}
function move(step) {
  const a=form.value.figures, i=a.indexOf(fileInfo.value.figure), j=a.indexOf(sibling(step));
  [a[i],a[j]]=[a[j],a[i]];
}
</script>

<style scoped>
.doc-progress,.doc-bar,.doc-line,.doc-mark { display:flex; gap:5px; align-items:center; }
.doc-progress { margin:10px 0; }
.doc-progress i { height:5px; border-radius:3px; flex:1; background:#e5ebf5; }
.doc-progress .done { background:#327aff; }
.missing { color:#af570d; margin-left:auto; }
.doc-mark { font-size:13px; border-left:1px solid var(--line); padding:0 12px; }
.doc-mark input { accent-color:var(--blue); }
.doc-bar { padding:7px 12px; justify-content:space-between; font-size:13px; color:var(--muted); border-bottom:1px solid var(--line); min-width:0; }
.doc-direct { flex:1; overflow:auto; background:#f3f6fb; }
.doc-inner { max-width:840px; padding:20px; margin:auto; }
.doc-inner section { background:white; padding:14px 20px; }
.doc-inner h3 { font-size:16px; border-bottom:1px solid var(--line); padding-bottom:10px; }
.doc-inner strong { display:block; margin-bottom:8px; font-weight:600; }
.doc-inner small { color:var(--muted); font-weight:400; margin-left:8px; }
.doc-inner dl,.doc-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.doc-inner dt { color:var(--muted); font-size:12px; }
.doc-inner dd { margin:0; }
.doc-inner output { background:#f4f7fb; }
.doc-text { min-height:132px; font-size:16px; line-height:1.7; }
.doc-file img { width:42px; height:36px; object-fit:cover; border-radius:4px; }
.doc-file span { min-width:0; overflow-wrap:anywhere; }
.doc-file small { display:block; color:var(--muted); }
.doc-inspector { display:grid; gap:12px; overflow-wrap:anywhere; }
.doc-inspector img { max-width:100%; max-height:28vh; margin:auto; }
.doc-line { justify-content:space-between; }
.mobile-writing { align-items:end; }
.mobile-writing section { width:100%; border-radius:14px 14px 0 0; padding:16px 16px calc(16px + env(safe-area-inset-bottom)); }
.mobile-writing .doc-text { height:26dvh; overflow:auto; }
@media(max-width:640px) {
 .doc-mark { display:none; }
 .doc-inner { padding:0; }
 .doc-inner section { padding:12px; }
 .doc-fields { grid-template-columns:1fr; }
 .doc-bar { padding:4px; }
}
</style>

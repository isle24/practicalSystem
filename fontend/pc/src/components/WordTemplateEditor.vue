<template>
  <div class="word-catalog">
    <article v-for="(label,key) in courseTitles" :key="key">
      <FileText :size="23" color="#2467de" />
      <div><strong>{{ label }}</strong><p>{{ key==='report'?'学生填写，报告、照片及证明整份验收。':key==='syllabus'?'指导教师填写，保留撰写人和学院审定栏。':'指导教师填写，保留封面与原件字数提示。' }}</p></div>
      <el-button :loading="busy && kind===key" :disabled="busy" @click="open(key)">编辑模板</el-button>
    </article>
    <p v-if="error && !layout" role="alert">{{ error }}</p>
  </div>
  <WordWorkspace v-if="layout" ref="screen" title="Word 填报模板" :compact="compact" :status="'当前 v'+data.current" :error="error" :message="message" right-name="栏目设置" @close="close">
    <template #tabs>
      <button :class="{current:!preview}" @click="preview=false"><SquarePen :size="16"/>编辑模板</button>
      <button :class="{current:preview}" @click="preview=true"><Eye :size="16"/>样例预览</button>
    </template>
    <template #actions>
      <button class="border" :disabled="busy" @click="save(false)">保存草稿</button>
      <button class="primary" :disabled="busy" @click="save(true)">发布新版</button>
    </template>
    <template #left>
      <h3>模板结构</h3>
      <small>{{ layout.name }}</small>
      <button v-for="(text,i) in front" :key="'f'+i" class="row" @click="goFront(i)"><BookOpen :size="15"/>{{ text }}</button>
      <button v-for="(block,i) in layout.blocks" :key="i" class="row" :class="{chosen:i===active,sub:block.level===3 || !block.level}" @click="select(i)">
        {{ block.key==='title'?'报告题目':block.title || '未命名' }}
      </button>
      <button v-if="!preview" class="border" @click="add"><Plus :size="15"/>添加版式元素</button>
    </template>
    <SocialPaper ref="paper" :layout="layout" :values="sample" :record="example" :design="!preview" :mark="!preview" :active="active" @select="active=$event">
      <template #actions>
        <button v-if="!preview" @click="add"><Plus :size="15"/>添加元素</button>
        <select class="versions" aria-label="打开版本" @change="history">
          <option value="">版本记录</option>
          <option value="draft">最近草稿或发布版</option>
          <option v-for="item in data.history" :key="item.id" :value="item.id">v{{ item.version }}　{{ item.updated_at }}</option>
          <option value="0">v1.0　学校原版</option>
        </select>
      </template>
      <template #extra="{block}"><div v-if="block.images && !preview" class="example-image"><ImagePlus :size="20"/>照片与图注位置</div></template>
    </SocialPaper>
    <template #right>
      <section v-if="preview"><h3>样例预览</h3><p>页面使用示例内容。确认版式后可发布新版本。</p></section>
      <template v-else>
        <section v-if="block" class="settings">
          <h3>栏目设置</h3>
          <label v-if="block.key!=='title'">{{ block.key?'栏目标题':'固定文字' }} · 必填<input v-model="block.title" maxlength="180" placeholder="最多 180 字" class="ctrl"></label>
          <template v-if="block.key">
            <label>绑定字段 · 必填
              <select :value="block.key" class="ctrl" :disabled="block.key==='title'" @change="bind($event.target.value)">
                <option v-for="b in data.original.blocks.filter(b=>b.key && (b.key==='title')===(block.key==='title'))" :key="b.key" :value="b.key">{{ b.title || '报告题目' }}</option>
              </select>
            </label>
            <p>{{ kind==='report'?'学生填写':'教师填写' }} · {{ data.required.includes(block.key)?'提交时必填':'选填' }}。更换绑定将与对应栏目交换字段。</p>
          </template>
          <label v-if="block.key!=='title'">标题级别 · 必填
            <select v-model="block.level" class="ctrl"><option v-for="(v,i) in ['正文','一级标题','二级标题','三级标题']" :key="v" :value="i">{{ v }}</option></select>
          </label>
          <div class="controls">
            <button class="border" :disabled="active<1" @click="move(-1)">上移</button><button class="border" :disabled="active>=layout.blocks.length-1" @click="move(1)">下移</button>
            <button v-if="!block.key" @click="remove">移除</button>
          </div>
        </section>
        <section v-if="block" class="settings">
          <h3>正文排版 <small>选填 · 默认沿用原版</small></h3>
          <div v-if="block.key!=='title' && (block.key || !block.level)" class="grid">
            <label>字体<select v-model="block.font" class="ctrl"><option v-for="font in data.fonts" :key="font">{{ font }}</option></select></label>
            <label>字号<select v-model="block.size" class="ctrl"><option v-for="(s,i) in sizes" :key="s" :value="s">{{ sizeNames[i] }}</option></select></label>
            <label>行距<select v-model="block.line" class="ctrl"><option v-for="s in [1,1.4,1.5,1.95,2]" :key="s" :value="s">{{ s }} 倍</option></select></label>
            <label>首行缩进<select v-model="block.indent" class="ctrl"><option v-for="s in [0,1,2]" :key="s" :value="s">{{ s }} 字符</option></select></label>
          </div>
          <label v-if="imageKeys.includes(block.key)"><input v-model="block.images" type="checkbox" :disabled="['activities','evidence'].includes(block.key)">允许插入配图</label>
          <label v-if="active>0"><input v-model="block.break" type="checkbox">段前分页</label>
        </section>
        <section>
          <h3>正文页边距 <small>选填 · 10–40 mm</small></h3>
          <div class="grid"><label v-for="(text,key) in edges" :key="key">{{ text }}（mm）<input v-model.number="layout.margins[key]" class="ctrl" type="number" min="10" max="40" step=".01"></label></div>
        </section>
      </template>
      <div class="wp-note">发布后，首次保存的资料采用新版。已有草稿、提交件和历史归档保留原版。封面、系统数据、提交要求与签字栏由业务提供。</div>
    </template>
  </WordWorkspace>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { BookOpen, Eye, FileText, ImagePlus, Plus, SquarePen } from '@lucide/vue';
import { request } from '../api/client';
import { courseTitles } from '../../../shared/socialPracticeDocuments';
import { sizeNames, sizes } from '../../../shared/components/word/wordText';
import WordWorkspace from '../../../shared/components/word/WordWorkspace.vue';
import SocialPaper from '../../../shared/components/SocialPaper.vue';
const kind=ref(''), data=ref(null), preview=ref(false), active=ref(-1), paper=ref(null), screen=ref(null);
const error=ref(''), message=ref(''), busy=ref(false), saved=ref('');
const layout=computed(()=>data.value?.layout);
const block=computed(()=>layout.value?.blocks[active.value]);
const front=computed(()=>kind.value==='report'?['报告封面','封面背页','目录']:['封面']);
const edges={top:'上',bottom:'下',left:'左',right:'右'};
const imageKeys=computed(()=>data.value.original.blocks.filter(b=>b.images).map(b=>b.key));
const media=window.matchMedia('(max-width:1050px)');
const compact=ref(media.matches);
const resize=()=>{compact.value=media.matches;};
media.addEventListener('change',resize);
onBeforeUnmount(()=>media.removeEventListener('change',resize));
const example={cover:{department:'示例学院',student:'示例学生',class_name:'一班',number:'20260001',teacher:'指导教师',term:'2026 学年第 1 学期',location:'校园湖畔步道',course_code:'SJ01',credit_hours:'2 / 32',grade:'2026 级',count:'36',organizer:'示例学院',majors:'建筑学'}};
const sample=computed(()=>({
  ...Object.fromEntries(data.value.original.blocks.filter(b=>b.key).map(b=>[b.key,'本栏填写'+b.title.replace(/^[\d.一二三四五、 ]+|：$/g,'')+'。'])),
  title:'从湖畔步道到教学楼的无障碍通行调研', activities:'小组沿湖畔步道走访，逐段记录路面的坡度和入口的宽度，并邀请师生分享日常通行中遇到的困难。',
  abstract:'通过实地测量、访谈和路线记录，梳理校园主要通道的使用情况，提出改进建议。',practice_method:'team',activity_type:'社会调查',team_name:'校园观察小组',
  start_date:'2026-10-12',end_date:'2026-10-16',document_date:'2026-12-01',
}));
function discard() { return saved.value===JSON.stringify(layout.value) || window.confirm('当前模板有未保存的修改，确定放弃？'); }
function close(){ if(!busy.value && discard()) { data.value=null; error.value=''; message.value=''; } }
async function open(type,id) {
  if(busy.value || (layout.value && !discard())) return;
  kind.value=type; busy.value=true; error.value=''; message.value='';
  try {
    data.value=await request('/template/word-layout?kind='+type+(id==null?'':'&id='+id));
    saved.value=JSON.stringify(layout.value);
    preview.value=false;
    await nextTick();
    select(layout.value.blocks.findIndex(b=>b.key===(type==='report'?'activities':data.value.required[0])));
  } catch(e) {error.value=e.message;} finally {busy.value=false;}
}
function history(event) {
  const id=event.target.value;
  event.target.value='';
  if(id) open(kind.value,id==='draft'?null:id);
}
async function save(publish) {
  if(publish && !window.confirm('将此版式发布给本校新材料？已有资料保留原版。')) return;
  busy.value=true; error.value=''; message.value='';
  try {
    data.value=await request('/template/save-word-layout',{method:'POST',body:JSON.stringify({kind:kind.value,layout:layout.value,publish})});
    saved.value=JSON.stringify(layout.value);
    message.value=publish?'已发布 v'+data.value.current:'草稿已保存，尚未发布。';
  } catch(e){error.value=e.message;} finally{busy.value=false;}
}
function goFront(i){active.value=-1; paper.value.show(i); screen.value.hide();}
function select(i){ active.value=i; paper.value?.jump(i); screen.value?.hide(); }
function bind(key) {
  const other=layout.value.blocks.find(b=>b.key===key);
  const target=block.value;
  [other.key,target.key]=[target.key,other.key];
  [other.images,target.images]=[target.images,other.images];
}
function add(){
  const i=active.value+1;
  layout.value.blocks.splice(i,0,{...data.value.original.blocks[0],key:'',title:'固定文字',level:0,images:false,break:false});
  select(i);
}
function move(step){
  const rows=layout.value.blocks, i=active.value+step;
  rows.splice(i,0,rows.splice(active.value,1)[0]);
  select(i);
}
function remove(){
  layout.value.blocks.splice(active.value,1);
  select(Math.max(0,active.value-1));
}
</script>

<style scoped>
.word-catalog { overflow:auto; }
.word-catalog article { display:flex; align-items:center; gap:14px; padding:20px 14px; border-bottom:1px solid var(--el-border-color); }
.word-catalog article div { flex:1; }
.word-catalog p { color:var(--el-text-color-secondary); margin:5px 0 0; }
.settings { display:grid; gap:10px; }
.settings h3 { margin:0; }
.grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.controls { display:flex; gap:6px; }
.versions { min-width:85px; width:104px; padding:5px; border:0; background:white; }
.example-image { min-height:126px; display:flex; align-items:center; justify-content:center; gap:10px; border:1px dashed #b4c9eb; color:#617fa4; background:#f6faff; margin:10px auto; break-inside:avoid; }
</style>

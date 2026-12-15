import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { reportGroups } from './socialPracticeDocuments';
import { attachmentImageUrl } from './filePreview';

export function useSocialDocument(props, emit) {
  const kind = props.target.kind;
  const report = kind === 'report';
  const busy = ref(false), error = ref(''), notice = ref(''), record = ref(null), form = ref({}), original = ref(''), files = ref([]);
  let alive = true;
  onBeforeUnmount(() => { alive = false; });
  const layout = computed(() => record.value?.layout);
  const editable = computed(() => !props.material && !!record.value?.editable && !busy.value);
  const required = computed(() => record.value?.required_on_submit || []);
  const dirty = computed(() => original.value !== '' && original.value !== snapshot());
  const status = computed(() => ({ draft: '草稿', submitted: '已定稿', wait: '待审核', accept: '已通过', modify: '已退回' }[record.value?.status] || '未填写'));
  const legacy = computed(() => report && record.value?.has_online_form === false && ['wait','accept'].includes(record.value.status));
  const exportable = computed(() => !props.material && (legacy.value ? record.value.status==='accept' : ['submitted','wait','accept'].includes(record.value?.status)));
  function exportWord() {
    const payload = { kind, project_id:props.target.project_id };
    if (!report) payload.teacher_id=props.target.teacher_id;
    if (!legacy.value) payload.source='form';
    error.value='';
    notice.value='正在创建导出任务…';
    emit('export',payload,(task,reason)=>{
      notice.value=task?'导出任务 #'+task.id+' 已创建，请到下载中心领取。':'';
      error.value=reason || '';
    });
  }
  const labels = computed(() => Object.fromEntries((layout.value?.blocks || []).filter(b=>b.key).map(b=>[b.key,b.key==='title'?'报告题目':b.title.replace(/^[\d.]+ |：$/g,'')])));
  const sections = computed(() => layout.value?.blocks.filter(b=>b.images) || []);
  const coverFields = report ? reportGroups[0].fields.filter(([key])=>!['title','abstract'].includes(key)) : kind==='summary' ? [['document_date','落款日期','date']] : [];
  const fixed = key => report && key!=='team_name' && !!record.value?.cover?.[key];
  const wordCount = computed(() => Array.from(Object.keys(labels.value).map(key => form.value[key] || '').join('').replace(/\s/gu,'')).length);
  const attachments = computed(() => files.value.map(file => {
    const id = Number(file.file_id || file.id);
    const figure = form.value.figures?.find(f=>f.file_id===id);
    const proof = form.value.proof_ids?.includes(id);
    const image = (file.blob?.mime_type || file.mime_type || '').startsWith('image/');
    return { id, source:file, name:file.download_name || file.name, figure, proof, image,
      section:figure?.section || 'evidence', url:image ? attachmentImageUrl(file) : '' };
  }));
  const photos = computed(() => attachments.value.filter(f=>f.figure && !f.proof));
  const proofs = computed(() => attachments.value.filter(f=>f.proof));
  const checks = computed(() => {
    const list = required.value.map(key=>({key, label:labels.value[key], done:!!form.value[key]?.trim()}));
    const rule = record.value?.material_requirements;
    if (rule?.photo) list.push({key:'activities',label:'实践照片',done:photos.value.length>0});
    if (rule?.proof) list.push({key:'evidence',label:'实践证明',done:proofs.value.length>0});
    return list;
  });
  function snapshot() { return JSON.stringify([form.value,files.value.map(f=>f.file_id || f.id)]); }
  function update(key, { text, paragraphs }) {
    form.value[key] = text;
    if (paragraphs) {
      if (text) form.value.rich[key] = paragraphs;
      else delete form.value.rich[key];
    }
    notice.value = '';
  }
  function setBusy(value) { busy.value = value; emit('busy',value); }
  async function load() {
    error.value = '';
    try {
      const query = new URLSearchParams({ project_id: props.target.project_id });
      if (!report) { query.set('kind', kind); query.set('teacher_id', props.target.teacher_id); }
      const data = props.material || await props.request('/social-practice/' + (report ? 'student-report' : 'teacher-document') + '?' + query);
      if (!alive) return;
      record.value = data;
      files.value = [...(data.attachments || [])];
      const source = (report ? data.report_form : data.form) || {};
      form.value = { ...source, rich: source.rich || {}, ...(report ? { title:data.title || '', figures:source.figures || [], proof_ids:source.proof_ids || [] } : {}) };
      original.value = snapshot();
    } catch (e) { if (alive) error.value = e.message; }
  }
  onMounted(load);
  async function addFiles(input, proof, section) {
    const selected = [...input.files];
    input.value = '';
    if (!selected.length) return;
    error.value = ''; notice.value = ''; setBusy(true);
    try {
      for (const file of selected) {
        const pdf = file.type === 'application/pdf';
        if (!['image/jpeg','image/png','image/gif','image/webp'].includes(file.type) && !(proof && pdf)) throw new Error('请选择 JPG、PNG、GIF 或 WebP 图片，证明也可上传 PDF');
        const added = await props.upload(file, { category:'social_practice_material', is_temporary:'false' });
        if (!alive) return;
        if (added.blob_id && attachments.value.some(f=>f.source.blob_id===added.blob_id && (f.figure || f.proof))) throw new Error('材料中已有相同文件，请选择其他照片或证明');
        const id = Number(added.file_id);
        files.value.push({ ...added, mime_type:added.mime_type || file.type, name:added.name || file.name });
        if (proof) form.value.proof_ids.push(id);
        if (!pdf) form.value.figures.push({file_id:id, section, caption:'', width:100});
      }
    } catch (e) { if (alive) error.value = e.message; }
    finally { if (alive) setBusy(false); }
  }
  function remove(id) {
    files.value = files.value.filter(file=>Number(file.file_id || file.id)!==id);
    form.value.figures = form.value.figures.filter(f=>f.file_id!==id);
    form.value.proof_ids = form.value.proof_ids.filter(n=>n!==id);
  }
  async function save(submit) {
    if (busy.value) return;
    error.value = ''; notice.value = ''; setBusy(true);
    try {
      const data = record.value, { title, ...body } = form.value;
      const payload = report
        ? { id:data.id, plan_id:data.plan_id, project_id:props.target.project_id, student_id:data.student_id, submit_scope:'student', material_type:data.material_type,
            title, file_ids:attachments.value.map(f=>f.id), report_form:body, submit }
        : { project_id:props.target.project_id, teacher_id:props.target.teacher_id, kind, form:form.value, submit };
      payload.template_version = layout.value.version;
      await props.request('/social-practice/' + (report ? 'save-material' : 'teacher-document'), { method:'POST', body:JSON.stringify(payload) });
      if (!alive) return;
      await load();
      if (alive) {
        notice.value = submit ? (report ? '整份成果材料已提交审核。' : '已提交定稿，可以导出 Word。') : '草稿已保存。';
        emit('saved');
      }
    } catch (e) { if (alive) error.value = e.message; } finally { if (alive) setBusy(false); }
  }
  return { kind, report, record, form, busy, error, notice, layout, editable, required, dirty, status, legacy, exportable, exportWord,
    labels, sections, coverFields, fixed, wordCount, attachments, photos, proofs, checks, update, load, addFiles, remove, save };
}

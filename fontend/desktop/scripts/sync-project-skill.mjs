import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const check = process.argv.includes('--check');
const skill = join(root, 'server/tools/cli/skill/practical-system');
const desktopSkills = join(root, 'fontend/desktop/agent/skills');
const desktop = join(desktopSkills, 'practical-system');
const menusPath = join(root, 'fontend/shared/operation-guides.json');
const manifestPath = join(desktop, 'resources.json');
const canonicalText = value => {
  const bytes = Buffer.from(value);
  return bytes.filter((byte, index) => byte !== 13 || bytes[index + 1] !== 10);
};
const hash = value => createHash('sha256').update(canonicalText(value)).digest('hex');
const write = (path, value) => {
  if (existsSync(path)) {
    const current = readFileSync(path);
    if (check ? canonicalText(current).equals(canonicalText(value)) : current.equals(Buffer.from(value))) return;
  }
  if (check) throw Error(`Skill resource differs: ${path}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
};
const manifest = (base, paths) => JSON.stringify({
  version: 1,
  files: Object.fromEntries(paths.map(path => [path, hash(readFileSync(join(base, path)))])),
}, null, 2) + '\n';
const menus = JSON.parse(readFileSync(menusPath, 'utf8'));
if (!Array.isArray(menus) || !menus.length || new Set(menus.map(item => item.key)).size !== menus.length) throw Error('Invalid operation guide catalog');
const lines = ['# 菜单操作说明', '', '先按菜单名称或 key 定位说明；页面功能不等于 CLI 已开放能力。实际按钮、状态及权限以当前学校页面和实时能力目录为准。说明本身不授予权限。', '', '## 菜单索引', ''];
for (const item of menus) {
  const aliases = item.aliases?.length ? `（${item.aliases.join('、')}）` : '';
  lines.push(`- ${item.title}${aliases}：\`${item.key}\``);
}
for (const item of menus) {
  if (!item.key || !item.title || !item.purpose || !Array.isArray(item.steps) || !item.steps.length || item.steps.some(step => !step.action || !step.expected || !step.next)) throw Error(`Incomplete operation guide: ${item.key}`);
  lines.push('', `## ${item.title}`, '', `菜单 key：\`${item.key}\``, '', `用途：${item.purpose}`, '', '开始前：', ...item.prerequisites.map(value => `- ${value}`), '', '操作步骤：');
  item.steps.forEach((step, index) => lines.push(`${index + 1}. ${step.action} 完成标志：${step.expected} 下一步：${step.next}`));
  lines.push('', '完成后：', ...item.next.map(value => `- ${value}`), '', '遇到问题：', ...item.issues.map(value => `- ${value}`), '', item.capabilities.length ? `可查找的能力：${item.capabilities.map(value => `\`${value}\``).join('、')}。调用前逐项核对实时目录。` : '本菜单未列出可直接调用的业务能力；使用原页面完成操作，不构造未登记 API。');
}
const menuMarkdown = lines.join('\n') + '\n';
write(join(desktop, 'references/menu-guides.json'), readFileSync(menusPath));
const workflowSource = join(skill, 'references/workflows.md');
const workflowTarget = join(desktop, 'references/workflows.md');
const sourcesAvailable = existsSync(workflowSource);
if (!sourcesAvailable && !check) throw Error('CLI Skill source is required to generate resources');
const workflow = sourcesAvailable ? canonicalText(readFileSync(workflowSource)) : null;
const sections = (workflow || canonicalText(readFileSync(workflowTarget))).toString().split('\n## ').slice(1);
const titles = sections.map(s => s.split('\n', 1)[0].trim());
if (titles[0] !== '每次任务的顺序' || titles.length < 2 || new Set(titles).size !== titles.length
  || sections.some((s, i) => !titles[i] || Buffer.byteLength(titles[i]) > 240 || Buffer.byteLength(s) > 64 * 1024)) {
  throw Error('Invalid workflow sections');
}
const promptBytes = Buffer.byteLength(sections[0] + titles.slice(1).join('、'));
if (readFileSync(join(desktop, 'SKILL.md')).length + promptBytes + 128 > 32768) throw Error('Built-in Skill exceeds 32 KiB context budget');
const schoolResources = ['SKILL.md', 'references/workflows.md', 'references/menu-guides.json'];
if (sourcesAvailable) {
  write(join(skill, 'references/menu-guides.md'), menuMarkdown);
  write(workflowTarget, workflow);
  write(manifestPath, manifest(desktop, schoolResources));
} else {
  const metadata = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const path of schoolResources) {
    if (metadata.version !== 1 || metadata.files[path] !== hash(readFileSync(join(desktop, path)))) throw Error(`Invalid embedded Skill resource: ${path}`);
  }
}

const officeInstructions = ['ppt-master/SKILL.md', 'ppt-master/references/instructional.md', 'word/SKILL.md', 'excel/SKILL.md'];
const officeBytes = officeInstructions.reduce((total, path) => total + readFileSync(join(desktopSkills, path)).length, 2 * (officeInstructions.length - 1));
if (officeBytes > 16 * 1024) throw Error('Office Skills exceed 16 KiB context budget');
write(join(desktopSkills, 'office-resources.json'), manifest(desktopSkills, [...officeInstructions, 'ppt-master/LICENSE']));
console.log(`Desktop Skills ${check ? 'verified' : 'synchronized'}: ${menus.length} menu guides, ${officeBytes} bytes of Office instructions`);

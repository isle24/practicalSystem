export const tourConfig = {
  internship: ({ internshipPanelName }) => [
    {
      target: '.overview-switch',
      title: '查看实习进度',
      description: '在总览切换分类，查看当前账号的实习任务和待处理事项。',
    },
    {
      target: '[data-tour-panel="arrangements"]',
      title: '核对实习任务',
      description: `进入「${internshipPanelName('arrangements')}」，查看实习时间、实习单位与指导教师。`,
    },
    {
      target: '[data-tour-panel="reports"]',
      title: '办理实习材料',
      description: `从左侧进入「${internshipPanelName('journals')}」或「${internshipPanelName('reports')}」，提交材料或查看评阅进度。`,
    },
  ],
  practice: [
    {
      target: '[data-tour-panel="plans"]',
      title: '找到本学期课程',
      description: '学生从「我的课程」查看参与范围，教师从「开课任务」查看课程及教学班安排。',
    },
    {
      target: '[data-tour-panel="reports"]',
      title: '提交或评阅项目报告',
      description: '学生按课程要求提交项目报告，教师在「项目报告评阅」查看提交记录。',
    },
    {
      target: '[data-tour-panel="scores"]',
      title: '查看实验实训成绩',
      description: '从「成绩管理」查看项目成绩和课程成绩。任课教师可核对各评分项。',
    },
  ],
  socialPractice: [
    {
      target: '[data-tour-panel="centralized"]',
      title: '选择社会实践方式',
      description: '进入「项目管理」，查看可报名的集中项目，或按学校安排填报分散项目。',
    },
    {
      target: '[data-tour-panel="implementations"]',
      title: '跟进实施申请',
      description: '从「实施申请」查看提交要求和审核状态，并按页面提示补充材料。',
    },
    {
      target: '[data-tour-panel="materials"]',
      title: '提交实践成果',
      description: '实践结束后在「成果材料」提交报告与附件，并留意指导教师的审核意见。',
    },
  ],
  dataCenter: [
    {
      target: '[data-shortcut-id="stat"] .shortcut-tile-main',
      title: '查看统计报表',
      description: '打开「统计报表」，按当前权限范围查看学院、专业和实践业务数据。',
    },
    {
      target: '[data-shortcut-id="classManage"] .shortcut-tile-main',
      title: '核对学校基础档案',
      description: '通过年级、学院、专业和班级入口核对归属关系。教务导入与同步有独立入口。',
    },
  ],
  resourceCenter: [
    {
      target: '[data-shortcut-id="file"] .shortcut-tile-main',
      title: '查找校内文件与文档',
      description: '从「文件管理」找附件，从「文档中心」查阅已开放的制度与业务材料。',
    },
    {
      target: '[data-shortcut-id="templateLib"] .shortcut-tile-main',
      title: '领取业务模板',
      description: '到「模板库」查找本校发布的表格和材料模板，按对应业务的填写要求使用。',
    },
    {
      target: '.module-collection-grid .shortcut-tile-action',
      title: '把常用资源放到桌面',
      description: '点击应用卡片上的桌面快捷方式按钮，下次即可从桌面进入。',
    },
  ],
  pluginCenter: [
    {
      target: '.plugin-search',
      title: '查找已开放的插件',
      description: '按名称查询学校提供的插件，打开前可查看用途和权限说明。',
    },
    {
      target: '[data-tour="plugin-open"] .row-action-trigger',
      title: '打开可用插件',
      description: '在插件卡片的「操作」菜单中选择「打开」，按应用提示继续。',
      unavailable: '当前列表尚未显示可打开的插件，可按名称查询其他插件。',
    },
  ],
  favorite: [
    {
      target: '.favorites-toolbar',
      title: '查找个人和共享收藏',
      description: '按标题或网址搜索，并通过范围筛选查找个人、学校或学院共享的入口。',
    },
    {
      target: '.business-page-actions > button',
      title: '保存常用入口',
      description: '点击「新增收藏」保存常用网址。需要频繁访问时，可勾选「添加到我的桌面」。',
    },
  ],
  notebook: [
    {
      target: 'button[title="新建笔记"]',
      title: '记录实践教学备忘',
      description: '点击「新建笔记」，记录会议要点、实践安排或个人待办，支持 Markdown。',
    },
    {
      target: '.note-search',
      title: '找回已有笔记',
      description: '在搜索框输入关键词定位旧笔记，误删的笔记可到「回收站」查看。',
    },
  ],
  releaseNotes: [
    {
      target: '.business-page-caption',
      title: '查看版本更新说明',
      description: '按发布时间查看系统和客户端的更新记录，了解本次调整和修复。',
    },
    {
      target: '[data-tour="desktop-release"]',
      title: '找到客户端版本',
      description: '选择对应的客户端版本查看说明。如发布方提供安装包，可在该条记录下载。',
      unavailable: '当前页尚未显示客户端版本，可翻页查找标有「客户端」的更新记录。',
    },
  ],
  expenseManage: ({ canViewExpenses }) => [
    {
      target: '.expense-workspace-tabs',
      title: '切换经费办理事项',
      description: '在「经费计划表」按课程编制费用，在「经费汇总」核对各学院额度。预算和审批可从相邻标签进入。',
    },
    {
      target: canViewExpenses ? '[data-tour-panel="applications"]' : '[data-tour-panel="approvals"]',
      title: '按业务查看办理进度',
      description: canViewExpenses
        ? '进入「申请列表」，核对基地建设费用申请的办理状态。'
        : '进入「审批与抄送」，查看当前账号收到的审批和抄送记录。',
    },
  ],
  companyManage: [
    {
      target: '[data-tour-panel="baseCatalog"]',
      title: '维护基地列表',
      description: '可逐个新增或导入，允许留空。保存基地不会发起申报。',
    },
    {
      target: '[data-tour-panel="baseApplications"]',
      title: '查看基地申报',
      description: '从列表选择可用基地，带入已有资料。可保存草稿，补齐资料后提交。',
    },
    {
      target: '[data-tour-panel="baseUsage"]',
      title: '办理基地审批',
      description: '进入「基地审批」，核对提交资料与审核状态。',
    },
    {
      target: '[data-tour-panel="baseVisitRecords"]',
      title: '核对巡查与走访',
      description: '从「基地巡查」查看走访安排，从「走访记录」查找已有记录。',
    },
  ],
  config: ({ settingsPanels }) => {
    const featured = settingsPanels.filter(panel => ['schoolAppearance', 'menuManage'].includes(panel.key));
    return (featured.length ? featured : settingsPanels.slice(0, 1)).map(({ key, name }) => {
      const target = `[data-tour-panel="${key}"]`;
      if (key === 'schoolAppearance') return { target, title: '查看学校设置', description: `在「${name}」查看当前学校名称、登录页和默认界面等配置。` };
      if (key === 'menuManage') return { target, title: '核对菜单与角色权限', description: `通过「${name}」和「角色权限」核对入口与角色的对应关系。` };
      return { target, title: `查看${name}`, description: `从左侧进入「${name}」，查看当前账号可办理的设置事项。` };
    });
  },
  profile: [
    {
      target: '[data-tour-panel="general"]',
      title: '维护个人资料',
      description: '在「基本资料」设置头像，核对姓名和联系方式。修改后点击「保存修改」。',
    },
    {
      target: '[data-tour-panel="appearance"]',
      title: '调整桌面外观',
      description: '从外观设置选择主题和配色。学校开放个人壁纸时，也可在这里更换壁纸。',
    },
    {
      target: '[data-tour-panel="notifications"]',
      title: '选择通知方式',
      description: '进入「消息通知」，根据个人安排选择通知渠道与企业微信接收时间。',
    },
  ],
  educationSystem: [
    {
      target: '[data-tour="external-open"]',
      title: '进入学校教务系统',
      description: '点击「打开」进入学校配置的教务系统，按该系统的页面提示登录。',
    },
    {
      target: null,
      title: '按学期查询教学信息',
      description: '进入教务系统后，按学期查看课表、开课情况或教学班信息，具体范围由教务账号权限决定。',
    },
  ],
  thesisManagement: [
    {
      target: '[data-tour="external-open"]',
      title: '进入论文管理',
      description: '点击「打开」后按页面提示登录。学校启用授权登录时，首次使用可能需要确认账号绑定。',
    },
    {
      target: null,
      title: '核对论文办理进度',
      description: '进入论文系统后，按当前届次与角色查看选题、开题或材料提交要求及截止时间。',
    },
  ],
};

const externalModuleKeys = new Map([
  ['教务系统', 'educationSystem'],
  ['教务管理系统', 'educationSystem'],
  ['论文管理', 'thesisManagement'],
  ['论文系统', 'thesisManagement'],
  ['论文管理系统', 'thesisManagement'],
  ['毕业论文管理', 'thesisManagement'],
  ['毕业论文管理系统', 'thesisManagement'],
]);

export function externalModuleTourKey(name, id) {
  if (id === 'educationSystem' || id === 'thesisManagement') return id;
  return externalModuleKeys.get(name?.trim()) || '';
}

export function moduleTourKey(module) {
  if (module.type === 'favoriteLink' || module.source === 'menu') {
    return externalModuleTourKey(module.name, module.id);
  }
  return Object.prototype.hasOwnProperty.call(tourConfig, module.id) ? module.id : '';
}

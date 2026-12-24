const actions = {
  screenshot: '刷新窗口截图', click: '单击', double_click: '双击', right_click: '右键单击',
  move: '移动鼠标', drag: '拖动', scroll: '滚动', type: '输入文字', key: '按键',
};

export const computerLabel = params => '操作电脑 · ' + (Object.hasOwn(actions, params?.action) ? actions[params.action] : '窗口操作');

export function computerTool(rpc, countTool) {
  const pixel = { type: 'integer', minimum: 0, maximum: 1279 };
  return {
    name: 'computer_use',
    label: '操作电脑',
    description: '一次只执行一个动作。使用最新截图中的 frame 和原始像素坐标，左上角为 (0,0)。点击、移动、拖动和滚动填写 x、y，拖动另填 end_x、end_y。滚动 lines 正数向下、负数向上。type 只输入一行文字，key 只发送一个列出的键。每步执行后都有新的截图，无需另行请求。不要填写无关参数。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: Object.keys(actions) },
        frame: { type: 'integer', minimum: 1, description: '本步骤依据的最新截图序号' },
        x: pixel, y: pixel, end_x: pixel, end_y: pixel,
        lines: { type: 'integer', minimum: -8, maximum: 8, description: '仅滚动使用，不可为零' },
        text: { type: 'string', minLength: 1, maxLength: 512, description: '仅输入文字使用，不包含换行和控制字符' },
        key: { type: 'string', enum: ['enter','tab','escape','space','backspace','delete','up','down','left','right','home','end','page_up','page_down','select_all'] },
      },
      required: ['action', 'frame'],
      additionalProperties: false,
    },
    executionMode: 'sequential',
    async execute(_id, params, signal) {
      countTool();
      const result = await rpc('computer_use', params, signal);
      return { content: [{ type: 'text', text: computerLabel(params) + '，请根据新截图 frame=' + result.frame + ' 判断是否完成。' }], details: {} };
    },
  };
}

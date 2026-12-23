# 小剧场 SillyTavern 插件

这是一个独立的 SillyTavern 扩展，用于浏览小剧场网站中的游客内容，并将正文填入或发送到当前聊天。

## 功能

- 使用原网站游客账号和密码登录
- 按游客账号所属世界读取小剧场内容
- 广场搜索和详情查看
- 填入 SillyTavern 聊天输入框
- 发送到当前 SillyTavern 聊天
- 魔法棒入口和悬浮球入口
- 两个入口分别开关，默认都开启
- 跟随 SillyTavern 主题

插件不包含管理员、总管理员、多世界管理后台、投稿审核、备份恢复或网站主题管理功能。这些功能继续在原网站中使用。

## 安装

将本目录（至少包含 `manifest.json`、`index.js` 和 `style.css`）放入 SillyTavern 的第三方扩展目录：

```text
data/<你的用户>/extensions/third-party/mini-theater/
```

然后在 SillyTavern 中重新加载扩展。

## 重要：API 跨域配置

插件默认请求：

```text
https://mini-theater-review-loop.pages.dev
```

现有网站 API 主要按网站同源方式部署。若 SillyTavern 与网站不是同一 Origin，浏览器可能因 CORS 阻止登录和内容请求。此时需要在网站部署端为可信的 SillyTavern 来源增加受控 CORS 响应，不能使用 `no-cors` 作为解决方案。

扩展设置中可以修改 API 地址，但只应填写可信的小剧场 API 地址。

## 使用

1. 点击魔法棒中的“小剧场”，或点击右下角悬浮球。
2. 输入游客账号和密码并进入世界。
3. 在列表中搜索并打开小剧场。
4. 点击“填入”写入当前聊天输入框，或点击“发送”直接发送。
5. 通过扩展设置可以分别关闭魔法棒和悬浮球，也可以退出当前游客账号后切换账号。

当前版本不会保存游客密码，只保存登录会话和界面设置。

## 检查

```bash
npm run check
```

本目录是独立插件项目，不引用、不修改 `D:/vs/baocode/xiaojuchang` 网站项目。

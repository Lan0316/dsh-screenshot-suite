# dsh-screenshot-suite

> DeepSeek Harness（DSH）Windows 桌面端的**整屏截图 + 读图**插件。

## 截图

- **入口**：按 `Ctrl+Alt+S`，或点输入框右侧相机按钮选「截取屏幕」，或在输入框左下「+」菜单选第一项「截取屏幕」。
- 开始后 DSH 自动收起，屏幕冻结；**鼠标悬停**窗口可自动框选，也可以**拖拽**自选区域。
- 松手后进入调整状态：拖动 8 个手柄缩放、拖动选区内部平移；右上角显示像素尺寸。
- 确认条：`⧉ 复制` 写入剪贴板并退出；`✕ 取消` / `Esc` / 右键取消；`✓ 确认` 或 `Enter` 把截图放进当前输入框。
- 截图进入输入框后不会自动发送，可以先补充问题；回复生成中时会等结束后自动放入（最长约 90 秒）。

`Ctrl+Alt+S` 是系统级全局热键。本整合版只保留整屏截图，不包含旧版的「只截 DSH 窗口」入口和 `Ctrl+Alt+Shift+S`。

## 读图

插件同时提供 `read_any_image` 工具，可用于读取 PNG、JPEG、WebP、GIF、BMP、TIFF、AVIF、SVG、ICO、CUR、HEIC 等格式；大图会等比缩小到最长边 2560 像素以内，GIF 取第一帧，单文件上限 80 MB。

```text
用 read_any_image 看一下 C:\photos\sample.heic
```

## 隐私

- 截图抓屏、压暗、裁剪、PNG 编码均在内存中完成，不生成截图临时文件；只有点「复制」时才写剪贴板；确认后作为会话附件交由 DSH 保存。
- `read_any_image` 只读取指定本地图片；使用 Windows 图像组件兜底时在系统临时目录创建的文件会在转换后清理；规范化后的图片交由 DSH 附件服务保存。
- 插件不包含第三方上传、统计或账号服务。

## 已知限制

1. 仅支持 Windows。
2. `Ctrl+Alt+S` 被其他程序占用时，退回 DSH 有焦点时可用的页面级快捷键。
3. 悬停框选只识别可见的顶层窗口；`NVIDIA GeForce Overlay` 等全屏浮层可能被识别为全屏窗口。
4. `read_any_image` 依赖 DSH 的 `tools`、`attachments`、`fs` 等宿主服务及 `sharp`；宿主接口变化可能导致该工具未注册。
5. 仅支持整屏截图，同一时刻只允许一次框选；更新插件后请重启 DSH 或刷新窗口。

> 版本更新记录见 [GitHub Releases](https://github.com/Lan0316/dsh-screenshot-suite/releases)。

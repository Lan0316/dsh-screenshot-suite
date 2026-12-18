# 更新记录

## 1.0.0 — 2026-12-18

首个以 `dsh-screenshot-suite` 独立发布的整合版。

- 保留 `dsh-quick-screenshot 0.3.11` 的整屏截图能力：在真实屏幕上冻结、悬停窗口或拖拽框选、调整选区、确认条与复制/取消/确认。
- 入口统一为整屏截图：全局热键 `Ctrl+Alt+S`、输入框右侧相机按钮、输入框左下「+」菜单第一项「截取屏幕」。
- 停用旧版「只截 DSH 窗口」入口与 `Ctrl+Alt+Shift+S`；清理插件介绍、语言资源和使用说明中的旧功能文案。
- 合入 `dsh-desktop-snap` 的 `read_any_image` 工具，可读取 PNG、JPEG、WebP、GIF、BMP、TIFF、AVIF、SVG、ICO、CUR、HEIC 等格式的本地图片。
- 同步版本元数据、仓库链接、发布文件清单和诊断用客户端版本号；打包时保留 `runtime/` Python 脚本与全部安装产物。
- 调整悬停候选测试，使其在本机存在 `NVIDIA GeForce Overlay` 等顶层全屏浮层时仍能正确验证结果。

### 更早版本

`0.1.0` 至 `0.3.11` 为原 `dsh-quick-screenshot` 项目的开发历史，记录见旧仓库的 Releases。

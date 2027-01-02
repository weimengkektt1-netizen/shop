# 大马优品 MYYouPin · Android 手机 App 使用与打包说明

本项目已集成 **Capacitor 7 Android 原生工程**（`android/`，当前版本 `v1.1.0`），打开 App 后直接加载线上商城 `https://myyoupin.com`，与网站保持 100% 实时同步。

## 核心特性

- **网站更新，App 自动同步**：App 启动直接打开 `https://myyoupin.com`，平时新增商品、修改价格、上新页面或更新功能，只需照常更新网站，用户手机里的 App 打开即是最新版本，无需重新打包或重新安装 APK。
- **全角色功能完整一致**：买家商城、购物车/结账、钱包、客服议价、商家工作台、选品库、代理管理台与超级管理员后台全部可用。
- **旗舰级 Android 原生体验适配**：
  - 专属大马优品自适应图标与无缝橙红渐变启动页（SplashScreen）
  - Android 15 Edge-to-Edge 状态栏与底部手势条安全区适配 + 弹出软键盘自动隐藏底部导航栏与客服悬浮按钮
  - 智能下拉刷新（`SwipeRefreshLayout`）与顶部品牌加载进度条（弹窗/聊天内滚动不误触刷新）
  - GitHub Pages SPA 子路由 HTTP 404 兼容处理（子页面刷新、深链直达绝不误跳离线页）
  - 原生剪贴板复制（收款银行账号/优惠码/分享链接）、原生 CSV 导出保存到手机 `Downloads/MYYouPin`、原生系统打印 / 保存 PDF（订单与发货单）
  - 原生 Android 系统通知栏提醒 + 叮咚提示音，点击通知直达对应订单/客服页面
  - 硬件/手势返回键智能分层：优先关闭抽屉/客服窗口 → 返回上一页 → 首页 2 秒内连按两次退出
  - 相机、图片与视频上传权限齐全（支持付款凭证、退款举证、评价图/视频、商品图/视频、CSV 导入）
  - 外部链接与付款二维码/附件图用 Chrome Custom Tabs 优雅查看（支持双指缩放与一键返回），支持 `tel:` / `mailto:` / `whatsapp:` 唤起
  - 内置离线兜底页（`public/offline.html`）+ 运行期断网/重连顶部状态提示 + HTTPS-only 安全策略（禁止明文与 ADB 备份）

## 获取安装包（APK）

### 方式一：通过 GitHub Actions 云端自动打包（推荐，无需安装 Android Studio）
1. 将代码推送到 `main` 分支后，打开 GitHub 仓库的 **Actions** 页面。
2. 选择 **Build MYYouPin Android APK**，点击最新一次运行记录（或点击右上角 **Run workflow** 手动触发）。
3. 在页面底部 **Artifacts** 中下载 `MYYouPin-Android-APK`，解压后即可得到 `MYYouPin-Android.apk`，直接发到安卓手机安装。

### 方式二：本地命令行打包
需本机安装 Node.js 22、Java 21 与 Android SDK：
```bash
npm install
npm run android:apk
```
生成的 APK 路径为：`android/app/build/outputs/apk/debug/app-debug.apk`。

如需使用 Android Studio 打开调试：
```bash
npm run android:open
```

## 正式签名版（用于发布 Google Play 或长期免重装覆盖升级）

如需打正式签名包，先用 `keytool` 生成签名密钥，并在 GitHub Repository Secrets 中配置以下 4 个变量：
- `ANDROID_KEYSTORE_BASE64`（keystore 文件的 base64 编码）
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

配置后再次运行 **Build MYYouPin Android APK**，就会额外输出已签名的 `MYYouPin-Android-Release.apk`。

# 大马优品 MYYouPin · Android 手机 App 使用与打包说明

本项目已集成 **Capacitor 7 Android 原生工程**（`android/`），打开 App 后直接加载线上商城 `https://myyoupin.com`，与网站保持 100% 实时同步。

## 核心特性

- **网站更新，App 自动同步**：App 启动直接打开 `https://myyoupin.com`，平时新增商品、修改价格、上新页面或更新功能，只需照常更新网站，用户手机里的 App 打开即是最新版本，无需重新打包或重新安装 APK。
- **完整角色与功能一致**：买家商城、购物车/结账、钱包、客服议价、商家工作台、选品库、代理管理台与超级管理员后台全部可用。
- **原生体验适配**：
  - 专属大马优品 App 图标与橙红品牌启动页（SplashScreen）
  - Android 15 Edge-to-Edge 状态栏与底部手势条安全区适配（不遮挡顶部公告栏与底部导航栏）
  - 安卓实体/手势返回键支持：子页面返回上一页，首页 2 秒内连按两次退出
  - 相机与相册权限已配置，支持买家上传付款凭证/退款图、商家与管理员上传商品图
  - 断网自动显示内置离线提示页（`public/offline.html`），恢复网络自动重连
  - 支持 `https://myyoupin.com/...` 及 `myyoupin://...` 深链唤起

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

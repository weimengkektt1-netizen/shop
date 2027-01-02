# 大马优品 MYYouPin · Android 手机 App 使用与进阶配置指南（v1.2.0）

本项目已完整集成 **Capacitor 7 Android 原生工程**（`android/`，当前版本 `v1.2.0 / versionCode 4`），打开 App 即加载线上商城 `https://myyoupin.com`，与网站保持 **100% 实时同步更新**。

## 全套功能清单

1. **一键保存收款二维码到手机相册**：付款页与钱包充值页支持一键将 DuitNow / TNG / 银行二维码写入手机相册（`Pictures/MYYouPin`），直接切到 TNG eWallet / Maybank MAE 扫相册付款。
2. **手机端搜索实时联想 + 历史记录 + 热门词**：支持中/英/马来文商品、SKU 与中文分类名搜索，原生 Android 输入法零干扰。
3. **原生系统分享（WhatsApp / 微信 / Telegram）**：商品页与店铺页直接唤起安卓原生分享面板，附带商品标题、RM 价格与直达链接。
4. **Firebase FCM 离线锁屏推送就绪**：已集成 `@capacitor/push-notifications`、`supabase/migrations/053_android_fcm_push_tokens.sql` 与 `send-web-push` FCM HTTP v1 推送引擎；同时保留前台/在线即时系统通知与叮咚提示音。
5. **永久公开直链分发（GitHub Releases）+ 正式签名 APK/AAB 支持**：推送代码后自动发布免登录公开直链 `https://github.com/weimengkektt1-netizen/shop/releases/latest/download/MYYouPin-Android.apk`。
6. **官网 Android 下载横幅 + App 内版本更新提醒**：安卓浏览器访问官网自动展示下载条（App 内自动隐藏）；客户端启动自动检查 `/android-version.json` 提示新版升级。
7. **Android App Links 直达认证**：已配置 `android:autoVerify="true"` 与 `public/.well-known/assetlinks.json`。
8. **触感震动反馈（Haptics）+ 启动页平滑淡入过渡**：加购、收藏、切换底部导航、扫码、复制均有细腻原生微震动。
9. **弱网秒开优化**：`public/sw.js` 对静态 JS/CSS/图标启用 `Stale-While-Revalidate` 缓存，HTML 保持 Network-First 实时同步。
10. **快递条码原生扫描 + 异常崩溃监控**：后台与代理订单页集成 Google ML Kit 原生扫码（支持 J&T / Pos Laju / Ninja Van / SPX 面单条码与二维码），全局 JS 异常自动记录并支持 Sentry 上报。

---

## 获取安装包（无需登录 GitHub）

- **永久最新直链**：`https://github.com/weimengkektt1-netizen/shop/releases/latest/download/MYYouPin-Android.apk`
- 或进入仓库 **Releases** 页面下载 `MYYouPin-Android.apk`。

---

## 进阶可选配置（点亮商业上线能力）

### A. 启用正式签名 Release APK & Google Play AAB + App Links
1. 本地生成正式签名密钥：
   ```bash
   keytool -genkey -v -keystore myyoupin-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias myyoupin
   ```
2. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 添加 4 个 Secrets：
   - `ANDROID_KEYSTORE_BASE64`（运行 `base64 -w0 myyoupin-release.jks` 得到的字符串）
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`（例如 `myyoupin`）
   - `ANDROID_KEY_PASSWORD`
3. 查看正式证书 SHA-256 指纹：
   ```bash
   keytool -list -v -keystore myyoupin-release.jks -alias myyoupin | grep SHA256
   ```
   将得到的 SHA-256 填入 `public/.well-known/assetlinks.json` 即可点亮 WhatsApp/浏览器点击 `myyoupin.com` 链接直达 App。

### B. 启用 Firebase FCM 离线锁屏推送（杀后台也能收新订单）
1. 在 [Firebase Console](https://console.firebase.google.com/) 创建项目，添加 Android 应用（包名填 `com.myyoupin.app`），下载 `google-services.json`。
2. 在 GitHub Secrets 添加 `ANDROID_GOOGLE_SERVICES_JSON`（粘贴 `google-services.json` 完整 JSON 内容）。
3. 在 Firebase 项目设置 → **Service accounts** 生成私钥 JSON，在 Supabase Dashboard → Edge Functions Secrets 添加 `FCM_SERVICE_ACCOUNT_JSON`。
4. 在 Supabase SQL Editor 执行 `supabase/migrations/053_android_fcm_push_tokens.sql` 并重新部署 `send-web-push` Edge Function。

### C. 启用云端 Sentry 异常监控
在 GitHub Repository Variables 添加 `VITE_SENTRY_DSN` 即可自动上报线上前端与 App WebView 异常堆栈。

package com.myyoupin.app;

import android.Manifest;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.LayerDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.pm.PackageInfoCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String LIVE_URL = "https://myyoupin.com/";
    private static final String NOTIFICATION_CHANNEL_ID = "myyoupin_alerts";
    private static final String EXTRA_NOTIFICATION_ROUTE = "myyoupin_route";
    private static final int REQ_POST_NOTIFICATIONS = 4102;
    private static final long REFRESH_SAFETY_TIMEOUT_MS = 6500L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicInteger notificationIdSeed = new AtomicInteger(1000);

    private SwipeRefreshLayout swipeRefreshLayout;
    private ProgressBar topProgressBar;
    private volatile boolean pullToRefreshAllowed = true;
    private volatile boolean trustedOriginActive = true;
    private volatile String pendingNotificationRoute = null;
    private boolean lastKeyboardOpen = false;

    private final Runnable stopRefreshSafetyTask = () -> {
        if (swipeRefreshLayout != null && swipeRefreshLayout.isRefreshing()) {
            swipeRefreshLayout.setRefreshing(false);
        }
        hideLoadingProgress();
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannel();
        configureSystemBarsAndInsets();
        configureWebViewShell();
        captureNotificationRoute(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureNotificationRoute(intent);
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        if (requestCode == REQ_POST_NOTIFICATIONS) {
            boolean granted =
                grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            notifyWebPermissionChange(granted);
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private void configureSystemBarsAndInsets() {
        Window window = getWindow();
        applyLegacySystemBarColors(window);

        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(window, window.getDecorView());
        // White icons on dark #0F172A status bar; dark icons on white navigation bar
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(true);

        // Handle Android 15+ edge-to-edge insets cleanly for system bars, cutouts, and IME keyboard
        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            rootView.setBackgroundColor(Color.parseColor("#0F172A"));
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (view, windowInsets) -> {
                Insets systemBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(systemBars.bottom, ime.bottom);
                view.setPadding(systemBars.left, systemBars.top, systemBars.right, bottomInset);

                boolean keyboardOpen = ime.bottom > systemBars.bottom + 80;
                if (keyboardOpen != lastKeyboardOpen) {
                    lastKeyboardOpen = keyboardOpen;
                    notifyWebKeyboardState(keyboardOpen);
                }
                return WindowInsetsCompat.CONSUMED;
            });
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacySystemBarColors(Window window) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(Color.parseColor("#0F172A"));
            window.setNavigationBarColor(Color.parseColor("#FFFFFF"));
        }
    }

    private void configureWebViewShell() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Expose hardened native bridge for clipboard, CSV downloads, printing, and notifications
        webView.addJavascriptInterface(new MyYouPinNativeBridge(), "MyYouPinNative");

        // Handle direct HTTP file downloads cleanly via Android DownloadManager
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (url == null || !url.startsWith("http")) {
                return;
            }
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                if (mimeType != null && !mimeType.isEmpty()) {
                    req.setMimeType(mimeType);
                }
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) {
                    req.addRequestHeader("cookie", cookies);
                }
                if (userAgent != null) {
                    req.addRequestHeader("User-Agent", userAgent);
                }
                String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                req.setTitle(filename);
                req.setDescription("大马优品文件下载");
                req.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                );
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm != null) {
                    dm.enqueue(req);
                    Toast.makeText(this, "开始下载：" + filename, Toast.LENGTH_SHORT).show();
                }
            } catch (Exception ignored) {
                openExternalUri(Uri.parse(url));
            }
        });

        // Wrap WebView with smart Pull-to-Refresh + thin brand-orange top loading bar
        installRefreshAndProgressOverlay(webView);

        // Override WebViewClient ONLY to:
        // 1) Allow GitHub Pages SPA 404.html routes on myyoupin.com without falsely showing offline.html
        // 2) Safely handle tel:/mailto:/sms:/whatsapp: external schemes
        // 3) Keep trustedOriginActive accurately updated
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (handleExternalScheme(uri)) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                trustedOriginActive = isTrustedAppUrl(url);
                showLoadingProgress();
                super.onPageStarted(view, url, favicon);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                trustedOriginActive = isTrustedAppUrl(url);
                super.onPageFinished(view, url);
                finishLoadingIndicators();
                dispatchPendingNotificationRoute();
            }

            @Override
            public void onReceivedError(
                WebView view,
                WebResourceRequest request,
                WebResourceError error
            ) {
                if (request != null && request.isForMainFrame()) {
                    finishLoadingIndicators();
                }
                super.onReceivedError(view, request, error);
            }

            @Override
            public void onReceivedHttpError(
                WebView view,
                WebResourceRequest request,
                WebResourceResponse errorResponse
            ) {
                if (request != null && request.isForMainFrame() && errorResponse != null) {
                    int statusCode = errorResponse.getStatusCode();
                    Uri uri = request.getUrl();
                    String host = uri != null && uri.getHost() != null
                        ? uri.getHost().toLowerCase()
                        : "";
                    boolean isMyYouPinHost =
                        host.equals("myyoupin.com") || host.equals("www.myyoupin.com");
                    // GitHub Pages serves SPA sub-routes via 404.html with HTTP 404.
                    // Let React Router render the SPA normally instead of hijacking to offline.html.
                    if (statusCode == 404 && isMyYouPinHost) {
                        return;
                    }
                    // Only fall back to offline.html on real 5xx server failures
                    if (statusCode < 500) {
                        return;
                    }
                }
                finishLoadingIndicators();
                super.onReceivedHttpError(view, request, errorResponse);
            }
        });

        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageStarted(WebView webView) {
                showLoadingProgress();
            }

            @Override
            public void onPageLoaded(WebView webView) {
                finishLoadingIndicators();
            }

            @Override
            public void onReceivedError(WebView webView) {
                finishLoadingIndicators();
            }
        });
    }

    private void installRefreshAndProgressOverlay(WebView webView) {
        ViewGroup parent = (ViewGroup) webView.getParent();
        if (parent == null) {
            return;
        }
        int index = parent.indexOfChild(webView);
        ViewGroup.LayoutParams originalParams = webView.getLayoutParams();
        parent.removeView(webView);

        FrameLayout container = new FrameLayout(this);
        container.setLayoutParams(originalParams);

        swipeRefreshLayout = new SwipeRefreshLayout(this);
        swipeRefreshLayout.setColorSchemeColors(Color.parseColor("#EE4D2D"));
        swipeRefreshLayout.setProgressBackgroundColorSchemeColor(Color.WHITE);
        swipeRefreshLayout.setOnChildScrollUpCallback(
            (refreshParent, child) -> !pullToRefreshAllowed || webView.getScrollY() > 0
        );
        swipeRefreshLayout.setOnRefreshListener(() -> {
            mainHandler.removeCallbacks(stopRefreshSafetyTask);
            mainHandler.postDelayed(stopRefreshSafetyTask, REFRESH_SAFETY_TIMEOUT_MS);
            String currentUrl = webView.getUrl();
            if (currentUrl == null || currentUrl.startsWith("file://") || currentUrl.contains("offline.html")) {
                webView.loadUrl(LIVE_URL);
            } else {
                webView.reload();
            }
        });

        swipeRefreshLayout.addView(
            webView,
            new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        container.addView(
            swipeRefreshLayout,
            new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        );

        // Sleek 3dp brand-orange loading bar pinned at top edge
        topProgressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        topProgressBar.setIndeterminate(true);
        topProgressBar.setVisibility(View.GONE);
        ClipDrawable progressClip = new ClipDrawable(
            new ColorDrawable(Color.parseColor("#EE4D2D")),
            Gravity.START,
            ClipDrawable.HORIZONTAL
        );
        LayerDrawable layers = new LayerDrawable(
            new android.graphics.drawable.Drawable[] {
                new ColorDrawable(Color.TRANSPARENT),
                progressClip
            }
        );
        layers.setId(0, android.R.id.background);
        layers.setId(1, android.R.id.progress);
        topProgressBar.setProgressDrawable(layers);
        if (topProgressBar.getIndeterminateDrawable() != null) {
            topProgressBar.getIndeterminateDrawable().setTint(Color.parseColor("#EE4D2D"));
        }

        int barHeightPx = Math.max(4, Math.round(3 * getResources().getDisplayMetrics().density));
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            barHeightPx,
            Gravity.TOP
        );
        container.addView(topProgressBar, barParams);

        parent.addView(container, index);
    }

    private void showLoadingProgress() {
        mainHandler.post(() -> {
            if (topProgressBar != null) {
                topProgressBar.setVisibility(View.VISIBLE);
            }
            mainHandler.removeCallbacks(stopRefreshSafetyTask);
            mainHandler.postDelayed(stopRefreshSafetyTask, REFRESH_SAFETY_TIMEOUT_MS);
        });
    }

    private void hideLoadingProgress() {
        if (topProgressBar != null) {
            topProgressBar.setVisibility(View.GONE);
        }
    }

    private void finishLoadingIndicators() {
        mainHandler.post(() -> {
            mainHandler.removeCallbacks(stopRefreshSafetyTask);
            if (swipeRefreshLayout != null && swipeRefreshLayout.isRefreshing()) {
                swipeRefreshLayout.setRefreshing(false);
            }
            hideLoadingProgress();
        });
    }

    private boolean isTrustedAppUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        if (rawUrl.startsWith("file:///android_asset/public/")) return true;
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(scheme) || host == null) return false;
            String lowerHost = host.toLowerCase();
            return lowerHost.equals("myyoupin.com") || lowerHost.endsWith(".myyoupin.com");
        } catch (Exception e) {
            return false;
        }
    }

    private boolean handleExternalScheme(Uri uri) {
        if (uri == null || uri.getScheme() == null) return false;
        String scheme = uri.getScheme().toLowerCase();
        if (
            scheme.equals("tel") ||
            scheme.equals("mailto") ||
            scheme.equals("sms") ||
            scheme.equals("whatsapp")
        ) {
            openExternalUri(uri);
            return true;
        }
        return false;
    }

    private void openExternalUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "未找到可打开此链接的应用", Toast.LENGTH_SHORT).show();
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "大马优品订单与消息提醒",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("接收新订单、发货物流、钱包审核与买家/商家实时聊天提醒");
            channel.enableVibration(true);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void captureNotificationRoute(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra(EXTRA_NOTIFICATION_ROUTE);
        if (route != null && !route.trim().isEmpty()) {
            pendingNotificationRoute = route.trim();
            dispatchPendingNotificationRoute();
        }
    }

    private void dispatchPendingNotificationRoute() {
        String route = pendingNotificationRoute;
        if (route == null || route.isEmpty()) return;
        if (getBridge() == null || getBridge().getWebView() == null) return;

        String jsRoute = JSONObject.quote(route);
        mainHandler.post(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            getBridge().getWebView().evaluateJavascript(
                "if (typeof window.__myyoupinNavigate === 'function') { window.__myyoupinNavigate(" + jsRoute + "); }",
                value -> {
                    if (value != null && !value.equals("null")) {
                        pendingNotificationRoute = null;
                    }
                }
            );
        });
    }

    private void notifyWebKeyboardState(boolean open) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        String js =
            "if (typeof window.__myyoupinSetKeyboardOpen === 'function') { window.__myyoupinSetKeyboardOpen(" +
            (open ? "true" : "false") +
            "); }";
        mainHandler.post(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void notifyWebPermissionChange(boolean granted) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('myyoupin:native-notification-permission', { detail: { granted: " +
            (granted ? "true" : "false") +
            " } }));";
        mainHandler.post(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private boolean hasNotificationPermission() {
        if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private String sanitizeFilename(String rawName) {
        String base = rawName == null ? "" : rawName.trim();
        base = base.replaceAll("[\\\\/:*?\"<>|]+", "_");
        if (base.isEmpty() || base.equals(".") || base.equals("..")) {
            return "myyoupin-export.csv";
        }
        return base;
    }

    private class MyYouPinNativeBridge {

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                long code = PackageInfoCompat.getLongVersionCode(info);
                return info.versionName + " (" + code + ")";
            } catch (Exception e) {
                return "1.1.0";
            }
        }

        @JavascriptInterface
        public void setPullToRefreshEnabled(boolean enabled) {
            pullToRefreshAllowed = enabled;
        }

        @JavascriptInterface
        public String consumePendingRoute() {
            String route = pendingNotificationRoute;
            pendingNotificationRoute = null;
            return route != null ? route : "";
        }

        @JavascriptInterface
        public boolean copyToClipboard(String text) {
            if (!trustedOriginActive || text == null) return false;
            try {
                ClipboardManager cm =
                    (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null) return false;
                cm.setPrimaryClip(ClipData.newPlainText("MYYouPin", text));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveTextFile(String filename, String mimeType, String content) {
            if (!trustedOriginActive || content == null) return false;
            String safeName = sanitizeFilename(filename);
            String safeMime =
                (mimeType == null || mimeType.trim().isEmpty()) ? "text/csv" : mimeType.trim();
            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);

            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(
                        MediaStore.Downloads.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/MYYouPin"
                    );
                    Uri uri = getContentResolver().insert(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        values
                    );
                    if (uri == null) return false;
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) return false;
                        out.write(bytes);
                        out.flush();
                    }
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(
                        Environment.DIRECTORY_DOWNLOADS
                    );
                    if (!dir.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        dir.mkdirs();
                    }
                    File target = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(target)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                }
                mainHandler.post(() ->
                    Toast.makeText(
                        MainActivity.this,
                        "已保存到下载目录：" + safeName,
                        Toast.LENGTH_LONG
                    ).show()
                );
                return true;
            } catch (Exception e) {
                mainHandler.post(() ->
                    Toast.makeText(
                        MainActivity.this,
                        "保存文件失败，请检查存储权限",
                        Toast.LENGTH_SHORT
                    ).show()
                );
                return false;
            }
        }

        @JavascriptInterface
        public boolean printPage(String jobName) {
            if (!trustedOriginActive) return false;
            String safeJob =
                (jobName == null || jobName.trim().isEmpty()) ? "大马优品订单单据" : jobName.trim();
            mainHandler.post(() -> {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                PrintManager printManager =
                    (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) {
                    Toast.makeText(MainActivity.this, "当前设备不支持系统打印", Toast.LENGTH_SHORT).show();
                    return;
                }
                PrintDocumentAdapter adapter =
                    getBridge().getWebView().createPrintDocumentAdapter(safeJob);
                printManager.print(safeJob, adapter, new PrintAttributes.Builder().build());
            });
            return true;
        }

        @JavascriptInterface
        public boolean areNotificationsEnabled() {
            return hasNotificationPermission();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            if (!trustedOriginActive) return;
            mainHandler.post(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (
                        ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.POST_NOTIFICATIONS
                        ) != PackageManager.PERMISSION_GRANTED
                    ) {
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[] { Manifest.permission.POST_NOTIFICATIONS },
                            REQ_POST_NOTIFICATIONS
                        );
                        return;
                    }
                }
                if (!NotificationManagerCompat.from(MainActivity.this).areNotificationsEnabled()) {
                    openNotificationSettings();
                } else {
                    notifyWebPermissionChange(true);
                }
            });
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            if (!trustedOriginActive) return;
            mainHandler.post(() -> {
                Intent intent = new Intent();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                } else {
                    intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.fromParts("package", getPackageName(), null));
                }
                try {
                    startActivity(intent);
                } catch (ActivityNotFoundException ignored) {
                    // ignore on restricted devices
                }
            });
        }

        @JavascriptInterface
        public boolean showLocalNotification(String title, String body, String route) {
            if (!trustedOriginActive || !hasNotificationPermission()) return false;
            String safeTitle =
                (title == null || title.trim().isEmpty()) ? "大马优品新提醒" : title.trim();
            String safeBody = body == null ? "" : body.trim();
            String safeRoute = route == null ? "/notifications" : route.trim();

            Intent tapIntent = new Intent(MainActivity.this, MainActivity.class);
            tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            tapIntent.putExtra(EXTRA_NOTIFICATION_ROUTE, safeRoute);

            int notifId = notificationIdSeed.incrementAndGet();
            PendingIntent pendingIntent = PendingIntent.getActivity(
                MainActivity.this,
                notifId,
                tapIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(
                MainActivity.this,
                NOTIFICATION_CHANNEL_ID
            )
                .setSmallIcon(R.mipmap.ic_launcher)
                .setColor(Color.parseColor("#EE4D2D"))
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

            try {
                NotificationManagerCompat.from(MainActivity.this).notify(notifId, builder.build());
                return true;
            } catch (SecurityException e) {
                return false;
            }
        }
    }
}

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
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.LayerDrawable;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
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
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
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
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "MYYouPinApp";
    private static final String LIVE_URL = "https://myyoupin.com/";
    private static final String NOTIFICATION_CHANNEL_ID = "myyoupin_alerts";
    private static final String EXTRA_NOTIFICATION_ROUTE = "myyoupin_route";
    private static final int REQ_POST_NOTIFICATIONS = 4102;
    private static final long REFRESH_SAFETY_TIMEOUT_MS = 6500L;
    private static final long MIN_LAUNCH_OVERLAY_MS = 1000L;
    private static final int MAX_IMAGE_DOWNLOAD_BYTES = 12 * 1024 * 1024;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final AtomicInteger notificationIdSeed = new AtomicInteger(1000);

    private SwipeRefreshLayout swipeRefreshLayout;
    private ProgressBar topProgressBar;
    private View launchOverlay;
    private long launchOverlayShownAtMs = 0L;
    private volatile boolean pullToRefreshAllowed = true;
    private volatile boolean trustedOriginActive = true;
    private volatile String pendingNotificationRoute = null;
    private boolean lastKeyboardOpen = false;
    private boolean firstPaintFadedIn = false;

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
        ioExecutor.shutdownNow();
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

        // Smooth cold-start fade-in once the live site renders
        webView.setAlpha(0f);

        // Expose hardened native bridge (clipboard, CSV, gallery QR save, share, haptics, scanner, notifications)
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
        // 3) Keep trustedOriginActive accurately updated & smoothly fade WebView in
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
                revealWebViewSmoothly(view);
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
                    revealWebViewSmoothly(view);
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
                    if (statusCode < 500) {
                        return;
                    }
                }
                revealWebViewSmoothly(view);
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
                revealWebViewSmoothly(webView);
                finishLoadingIndicators();
            }

            @Override
            public void onReceivedError(WebView webView) {
                revealWebViewSmoothly(webView);
                finishLoadingIndicators();
            }
        });

        // Safety fallback so WebView always becomes visible even on unusual slow redirects
        mainHandler.postDelayed(() -> revealWebViewSmoothly(webView), 3500L);
    }

    private void revealWebViewSmoothly(WebView webView) {
        if (firstPaintFadedIn || webView == null) return;
        firstPaintFadedIn = true;
        long elapsed = SystemClock.elapsedRealtime() - launchOverlayShownAtMs;
        long delayMs = launchOverlay != null ? Math.max(0L, MIN_LAUNCH_OVERLAY_MS - elapsed) : 0L;
        mainHandler.postDelayed(() -> {
            webView.setAlpha(1f);
            if (launchOverlay != null && launchOverlay.getVisibility() == View.VISIBLE) {
                launchOverlay
                    .animate()
                    .alpha(0f)
                    .setDuration(280L)
                    .withEndAction(() -> {
                        if (launchOverlay != null) {
                            launchOverlay.setVisibility(View.GONE);
                        }
                    })
                    .start();
            } else {
                webView.animate().alpha(1f).setDuration(220L).start();
            }
        }, delayMs);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void installBrandedLaunchOverlay(FrameLayout container) {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(Color.WHITE);
        overlay.setClickable(true);
        overlay.setFocusable(true);
        overlay.setElevation(dp(12));

        // Centered brand logo + name + slogan ("优选好物，品质生活")
        LinearLayout centerGroup = new LinearLayout(this);
        centerGroup.setOrientation(LinearLayout.VERTICAL);
        centerGroup.setGravity(Gravity.CENTER_HORIZONTAL);

        ImageView logoView = new ImageView(this);
        logoView.setImageResource(R.drawable.launch_brand_logo);
        logoView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logoView.setContentDescription(getString(R.string.app_name));
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(92), dp(92));
        centerGroup.addView(logoView, logoParams);

        TextView titleView = new TextView(this);
        titleView.setText(R.string.app_name);
        titleView.setTextColor(Color.parseColor("#0F172A"));
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setLetterSpacing(0.08f);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        titleParams.topMargin = dp(18);
        centerGroup.addView(titleView, titleParams);

        TextView sloganView = new TextView(this);
        sloganView.setText(R.string.app_slogan);
        sloganView.setTextColor(Color.parseColor("#EE4D2D"));
        sloganView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        sloganView.setLetterSpacing(0.16f);
        sloganView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams sloganParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        sloganParams.topMargin = dp(10);
        centerGroup.addView(sloganView, sloganParams);

        FrameLayout.LayoutParams centerParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        centerParams.bottomMargin = dp(36);
        overlay.addView(centerGroup, centerParams);

        // Subtle loading indicator pinned cleanly near bottom
        LinearLayout bottomRow = new LinearLayout(this);
        bottomRow.setOrientation(LinearLayout.HORIZONTAL);
        bottomRow.setGravity(Gravity.CENTER_VERTICAL);

        ProgressBar spinner = new ProgressBar(this, null, android.R.attr.progressBarStyleSmall);
        spinner.setIndeterminate(true);
        if (spinner.getIndeterminateDrawable() != null) {
            spinner.getIndeterminateDrawable().setTint(Color.parseColor("#EE4D2D"));
        }
        bottomRow.addView(spinner, new LinearLayout.LayoutParams(dp(18), dp(18)));

        TextView hintView = new TextView(this);
        hintView.setText(R.string.app_loading_hint);
        hintView.setTextColor(Color.parseColor("#94A3B8"));
        hintView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        LinearLayout.LayoutParams hintParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        hintParams.setMarginStart(dp(8));
        bottomRow.addView(hintView, hintParams);

        FrameLayout.LayoutParams bottomParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL
        );
        bottomParams.bottomMargin = dp(44);
        overlay.addView(bottomRow, bottomParams);

        container.addView(
            overlay,
            new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        );
        launchOverlay = overlay;
        launchOverlayShownAtMs = SystemClock.elapsedRealtime();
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

        // Native branded launch screen with logo + "优选好物，品质生活" slogan
        installBrandedLaunchOverlay(container);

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
        if (route == null || route.trim().isEmpty()) {
            route = intent.getStringExtra("link_url");
        }
        if (route == null || route.trim().isEmpty()) {
            route = intent.getStringExtra("url");
        }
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

    private void resolveScanCallback(String callbackId, String code, String errorMessage) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        String js =
            "if (typeof window.__myyoupinResolveScan === 'function') { window.__myyoupinResolveScan(" +
            JSONObject.quote(callbackId == null ? "" : callbackId) +
            "," +
            (code == null ? "null" : JSONObject.quote(code)) +
            "," +
            (errorMessage == null ? "null" : JSONObject.quote(errorMessage)) +
            "); }";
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

    private String sanitizeFilename(String rawName, String fallback) {
        String base = rawName == null ? "" : rawName.trim();
        base = base.replaceAll("[\\\\/:*?\"<>|]+", "_");
        if (base.isEmpty() || base.equals(".") || base.equals("..")) {
            return fallback;
        }
        return base;
    }

    private void triggerVibration(String style) {
        String mode = style == null ? "light" : style.trim().toLowerCase();
        try {
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm =
                    (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                @SuppressWarnings("deprecation")
                Vibrator legacy = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                vibrator = legacy;
            }
            if (vibrator == null || !vibrator.hasVibrator()) {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().performHapticFeedback(
                        HapticFeedbackConstants.KEYBOARD_TAP
                    );
                }
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int effectId = VibrationEffect.EFFECT_TICK;
                if ("medium".equals(mode)) effectId = VibrationEffect.EFFECT_CLICK;
                else if ("success".equals(mode)) effectId = VibrationEffect.EFFECT_DOUBLE_CLICK;
                else if ("warning".equals(mode)) effectId = VibrationEffect.EFFECT_HEAVY_CLICK;
                vibrator.vibrate(VibrationEffect.createPredefined(effectId));
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                long ms = "success".equals(mode) ? 28L : "medium".equals(mode) ? 18L : 10L;
                vibrator.vibrate(
                    VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)
                );
            } else {
                @SuppressWarnings("deprecation")
                long ms = "success".equals(mode) ? 28L : 12L;
                //noinspection deprecation
                vibrator.vibrate(ms);
            }
        } catch (Exception ignored) {
            // Haptics are optional enhancement
        }
    }

    private class MyYouPinNativeBridge {

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                long code = PackageInfoCompat.getLongVersionCode(info);
                return info.versionName + " (" + code + ")";
            } catch (Exception e) {
                return "1.2.0";
            }
        }

        @JavascriptInterface
        public long getAppVersionCode() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                return PackageInfoCompat.getLongVersionCode(info);
            } catch (Exception e) {
                return 4L;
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
        public void hapticFeedback(String style) {
            if (!trustedOriginActive) return;
            mainHandler.post(() -> triggerVibration(style));
        }

        @JavascriptInterface
        public boolean shareContent(String title, String text, String url) {
            if (!trustedOriginActive) return false;
            String safeTitle = title == null ? "大马优品 MYYouPin" : title.trim();
            StringBuilder body = new StringBuilder();
            if (text != null && !text.trim().isEmpty()) {
                body.append(text.trim());
            }
            if (url != null && !url.trim().isEmpty()) {
                if (body.length() > 0) body.append("\n");
                body.append(url.trim());
            }
            if (body.length() == 0) {
                body.append(LIVE_URL);
            }
            String shareText = body.toString();
            mainHandler.post(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeTitle);
                    sendIntent.putExtra(Intent.EXTRA_TEXT, shareText);
                    Intent chooser = Intent.createChooser(sendIntent, "分享到 WhatsApp / 微信 / 好友");
                    startActivity(chooser);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "无法打开系统分享面板", Toast.LENGTH_SHORT).show();
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean saveImageUrlToGallery(String imageUrl, String filename) {
            if (!trustedOriginActive || imageUrl == null || !imageUrl.startsWith("https://")) {
                return false;
            }
            String safeName = sanitizeFilename(filename, "MYYouPin-QR-" + System.currentTimeMillis() + ".png");
            if (!safeName.toLowerCase().endsWith(".png") && !safeName.toLowerCase().endsWith(".jpg") && !safeName.toLowerCase().endsWith(".jpeg") && !safeName.toLowerCase().endsWith(".webp")) {
                safeName = safeName + ".png";
            }
            final String finalName = safeName;
            final String finalUrl = imageUrl.trim();

            ioExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(finalUrl).openConnection();
                    conn.setConnectTimeout(10000);
                    conn.setReadTimeout(15000);
                    conn.setInstanceFollowRedirects(true);
                    conn.connect();
                    if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                        throw new RuntimeException("HTTP " + conn.getResponseCode());
                    }
                    String contentType = conn.getContentType();
                    String mime = (contentType != null && contentType.startsWith("image/"))
                        ? contentType.split(";")[0].trim()
                        : (finalName.toLowerCase().endsWith(".jpg") || finalName.toLowerCase().endsWith(".jpeg")
                            ? "image/jpeg"
                            : "image/png");

                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    try (InputStream is = conn.getInputStream()) {
                        byte[] chunk = new byte[8192];
                        int total = 0;
                        int n;
                        while ((n = is.read(chunk)) != -1) {
                            total += n;
                            if (total > MAX_IMAGE_DOWNLOAD_BYTES) {
                                throw new RuntimeException("Image too large");
                            }
                            buffer.write(chunk, 0, n);
                        }
                    }
                    byte[] imageBytes = buffer.toByteArray();
                    if (imageBytes.length == 0) {
                        throw new RuntimeException("Empty image");
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Images.Media.DISPLAY_NAME, finalName);
                        values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                        values.put(
                            MediaStore.Images.Media.RELATIVE_PATH,
                            Environment.DIRECTORY_PICTURES + "/MYYouPin"
                        );
                        values.put(MediaStore.Images.Media.IS_PENDING, 1);
                        Uri uri = getContentResolver().insert(
                            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                            values
                        );
                        if (uri == null) throw new RuntimeException("MediaStore insert failed");
                        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                            if (out == null) throw new RuntimeException("OutputStream null");
                            out.write(imageBytes);
                            out.flush();
                        }
                        values.clear();
                        values.put(MediaStore.Images.Media.IS_PENDING, 0);
                        getContentResolver().update(uri, values, null, null);
                    } else {
                        File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                            "MYYouPin"
                        );
                        if (!dir.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            dir.mkdirs();
                        }
                        File target = new File(dir, finalName);
                        try (FileOutputStream fos = new FileOutputStream(target)) {
                            fos.write(imageBytes);
                            fos.flush();
                        }
                        MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[] { target.getAbsolutePath() },
                            new String[] { mime },
                            null
                        );
                    }

                    mainHandler.post(() -> {
                        triggerVibration("success");
                        Toast.makeText(
                            MainActivity.this,
                            "收款码已保存到手机相册，可直接打开 TNG / 银行 App 扫码",
                            Toast.LENGTH_LONG
                        ).show();
                    });
                } catch (Exception e) {
                    Log.w(TAG, "saveImageUrlToGallery failed", e);
                    mainHandler.post(() ->
                        Toast.makeText(
                            MainActivity.this,
                            "保存图片失败，请长按图片或截图保存",
                            Toast.LENGTH_SHORT
                        ).show()
                    );
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
            return true;
        }

        @JavascriptInterface
        public void scanBarcode(String callbackId) {
            if (!trustedOriginActive) {
                resolveScanCallback(callbackId, null, "UNTRUSTED_ORIGIN");
                return;
            }
            mainHandler.post(() -> {
                try {
                    GmsBarcodeScannerOptions options = new GmsBarcodeScannerOptions.Builder()
                        .setBarcodeFormats(
                            Barcode.FORMAT_CODE_128,
                            Barcode.FORMAT_CODE_39,
                            Barcode.FORMAT_CODE_93,
                            Barcode.FORMAT_EAN_13,
                            Barcode.FORMAT_EAN_8,
                            Barcode.FORMAT_ITF,
                            Barcode.FORMAT_CODABAR,
                            Barcode.FORMAT_QR_CODE
                        )
                        .enableAutoZoom()
                        .build();
                    GmsBarcodeScanner scanner = GmsBarcodeScanning.getClient(MainActivity.this, options);
                    scanner
                        .startScan()
                        .addOnSuccessListener(barcode -> {
                            String value = barcode != null ? barcode.getRawValue() : null;
                            if (value != null && !value.trim().isEmpty()) {
                                triggerVibration("success");
                                resolveScanCallback(callbackId, value.trim(), null);
                            } else {
                                resolveScanCallback(callbackId, null, "EMPTY_RESULT");
                            }
                        })
                        .addOnCanceledListener(() ->
                            resolveScanCallback(callbackId, null, "CANCELLED")
                        )
                        .addOnFailureListener(e -> {
                            Log.w(TAG, "GMS Barcode scan failed", e);
                            resolveScanCallback(
                                callbackId,
                                null,
                                e.getMessage() != null ? e.getMessage() : "SCANNER_UNAVAILABLE"
                            );
                        });
                } catch (Exception e) {
                    Log.w(TAG, "GMS Barcode scanner init error", e);
                    resolveScanCallback(callbackId, null, "SCANNER_UNAVAILABLE");
                }
            });
        }

        @JavascriptInterface
        public void reportJsError(String jsonPayload) {
            if (!trustedOriginActive || jsonPayload == null) return;
            String trimmed = jsonPayload.length() > 1500
                ? jsonPayload.substring(0, 1500)
                : jsonPayload;
            Log.e(TAG + "JS", trimmed);
        }

        @JavascriptInterface
        public boolean copyToClipboard(String text) {
            if (!trustedOriginActive || text == null) return false;
            try {
                ClipboardManager cm =
                    (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null) return false;
                cm.setPrimaryClip(ClipData.newPlainText("MYYouPin", text));
                mainHandler.post(() -> triggerVibration("light"));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveTextFile(String filename, String mimeType, String content) {
            if (!trustedOriginActive || content == null) return false;
            String safeName = sanitizeFilename(filename, "myyoupin-export.csv");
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
                mainHandler.post(() -> {
                    triggerVibration("success");
                    Toast.makeText(
                        MainActivity.this,
                        "已保存到下载目录：" + safeName,
                        Toast.LENGTH_LONG
                    ).show();
                });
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
        public boolean isFcmConfigured() {
            try {
                int appIdRes = getResources().getIdentifier(
                    "google_app_id",
                    "string",
                    getPackageName()
                );
                if (appIdRes == 0) return false;
                String appId = getString(appIdRes);
                return appId != null && !appId.trim().isEmpty();
            } catch (Exception e) {
                return false;
            }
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

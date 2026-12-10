package br.com.vestiubem.webview;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.google.android.material.appbar.MaterialToolbar;

import java.io.File;
import java.io.OutputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends AppCompatActivity {

    private static final String JS_INTERCEPT_DOWNLOADS =
            "(function(){if(window.__vbHook)return;window.__vbHook=true;" +
                    "document.addEventListener('click',function(e){" +
                    "var a=e.target&&e.target.closest?e.target.closest('a[download]'):null;" +
                    "if(!a)return;var href=a.getAttribute('href')||'';" +
                    "if(href.indexOf('data:image/')===0){e.preventDefault();" +
                    "var name=a.getAttribute('download')||'vestiubem-look.png';" +
                    "window.AndroidBridge.saveBase64Image(href,name);}},true);})();";

    private WebView webView;
    private SwipeRefreshLayout swipeRefresh;
    private ProgressBar progressBar;
    private View offlineView;

    private ValueCallback<Uri[]> filePathCallback;
    private Uri cameraImageUri;

    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private ActivityResultLauncher<String> cameraPermissionLauncher;
    private ActivityResultLauncher<String> storagePermissionLauncher;

    private ExecutorService imageExecutor;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private String pendingBase64;
    private String pendingFileName;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);

        applyInsets();
        setupLaunchers();
        setupToolbar();
        setupWebView();
        setupSwipeRefresh();
        setupOfflineRetry();

        imageExecutor = Executors.newSingleThreadExecutor();

        if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            // restored
        } else if (isNetworkAvailable()) {
            webView.loadUrl(BuildConfig.BASE_URL);
        } else {
            showOffline();
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }

    private void applyInsets() {
        View root = findViewById(R.id.root);
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
    }

    private void setupLaunchers() {
        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (filePathCallback == null) {
                        return;
                    }
                    Uri[] results = null;
                    Intent data = result.getData();
                    if (result.getResultCode() == RESULT_OK) {
                        if (data != null) {
                            results = WebChromeClient.FileChooserParams.parseResult(
                                    result.getResultCode(), data);
                        }
                        if ((results == null || results.length == 0) && cameraImageUri != null) {
                            results = new Uri[]{cameraImageUri};
                        }
                    }
                    filePathCallback.onReceiveValue(results);
                    filePathCallback = null;
                    cameraImageUri = null;
                });

        cameraPermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(),
                granted -> launchFileChooser());

        storagePermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(),
                granted -> {
                    if (granted) {
                        saveBase64Internal(pendingBase64, pendingFileName);
                    } else {
                        toast(R.string.storage_permission_denied);
                    }
                    pendingBase64 = null;
                    pendingFileName = null;
                });
    }

    private void setupToolbar() {
        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        setSupportActionBar(toolbar);
        if (getSupportActionBar() != null) {
            getSupportActionBar().setDisplayShowTitleEnabled(true);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        webView = findViewById(R.id.webview);
        webView.setBackgroundColor(Color.WHITE);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " VestiuBemAndroid/1.0");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false);
            }
        } catch (Throwable ignored) {
            // WebKit older than required; safe to ignore.
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new VbWebViewClient());
        webView.setWebChromeClient(new VbWebChromeClient());
        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setDownloadListener(this::handleDownload);
    }

    private void setupSwipeRefresh() {
        swipeRefresh = findViewById(R.id.swipe_refresh);
        swipeRefresh.setColorSchemeColors(ContextCompat.getColor(this, R.color.brand));
        swipeRefresh.setOnRefreshListener(() -> {
            if (isNetworkAvailable()) {
                hideOffline();
                webView.reload();
            } else {
                swipeRefresh.setRefreshing(false);
                showOffline();
            }
        });
    }

    private void setupOfflineRetry() {
        offlineView = findViewById(R.id.offline_view);
        progressBar = findViewById(R.id.progress);
        findViewById(R.id.retry_button).setOnClickListener(v -> {
            if (isNetworkAvailable()) {
                hideOffline();
                if (webView.getUrl() == null) {
                    webView.loadUrl(BuildConfig.BASE_URL);
                } else {
                    webView.reload();
                }
            } else {
                toast(R.string.offline_message);
            }
        });
    }

    private boolean isInternalHost(String host) {
        if (host == null) {
            return false;
        }
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("www.vestiubem.com")
                || h.equals("vestiubem.com")
                || h.equals("vestiu-bem.vercel.app");
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) {
            return true;
        }
        String scheme = uri.getScheme();
        if (scheme == null) {
            return true;
        }
        if (scheme.equals("http") || scheme.equals("https")) {
            if (isInternalHost(uri.getHost())) {
                return false;
            }
            openExternal(uri);
            return true;
        }
        if (scheme.equals("intent")) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                startActivity(intent);
            } catch (Exception e) {
                toast(R.string.no_app_for_link);
            }
            return true;
        }
        if (scheme.equals("mailto") || scheme.equals("tel") || scheme.equals("sms")
                || scheme.equals("whatsapp")) {
            openExternal(uri);
            return true;
        }
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            toast(R.string.no_app_for_link);
        }
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) {
            return false;
        }
        Network network = cm.getActiveNetwork();
        if (network == null) {
            return false;
        }
        NetworkCapabilities caps = cm.getNetworkCapabilities(network);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void showOffline() {
        progressBar.setVisibility(View.GONE);
        swipeRefresh.setRefreshing(false);
        offlineView.setVisibility(View.VISIBLE);
    }

    private void hideOffline() {
        offlineView.setVisibility(View.GONE);
    }

    private void launchFileChooser() {
        Intent contentIntent = new Intent(Intent.ACTION_GET_CONTENT);
        contentIntent.addCategory(Intent.CATEGORY_OPENABLE);
        contentIntent.setType("image/*");

        Intent chooser = Intent.createChooser(contentIntent, getString(R.string.chooser_title));

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED) {
            Intent capture = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            if (capture.resolveActivity(getPackageManager()) != null) {
                try {
                    File dir = new File(getCacheDir(), "captures");
                    if (!dir.exists() && !dir.mkdirs()) {
                        throw new IllegalStateException("Cannot create captures dir");
                    }
                    File photo = File.createTempFile("vb_", ".jpg", dir);
                    cameraImageUri = FileProvider.getUriForFile(
                            this, getPackageName() + ".fileprovider", photo);
                    capture.putExtra(MediaStore.EXTRA_OUTPUT, cameraImageUri);
                    capture.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{capture});
                } catch (Exception e) {
                    cameraImageUri = null;
                }
            }
        }

        fileChooserLauncher.launch(chooser);
    }

    private void handleDownload(String url, String userAgent, String contentDisposition,
                                String mimeType, long contentLength) {
        if (url == null) {
            return;
        }
        if (url.startsWith("data:image/")) {
            new AndroidBridge().saveBase64Image(url, "vestiubem-look.png");
            return;
        }
        if (url.startsWith("blob:")) {
            String safe = url.replace("\\", "\\\\").replace("'", "\\'");
            String js = "(function(){fetch('" + safe + "').then(function(r){return r.blob();})"
                    + ".then(function(b){var fr=new FileReader();fr.onload=function(){"
                    + "window.AndroidBridge.saveBase64Image(fr.result,'vestiubem-look.png');};"
                    + "fr.readAsDataURL(b);});})();";
            webView.evaluateJavascript(js, null);
            return;
        }
        try {
            String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            if (userAgent != null) {
                request.addRequestHeader("User-Agent", userAgent);
            }
            if (mimeType != null) {
                request.setMimeType(mimeType);
            }
            request.setTitle(fileName);
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(request);
                toast(R.string.download_started);
            }
        } catch (Exception e) {
            toast(R.string.download_failed);
        }
    }

    private void shareCurrentPage() {
        String url = webView.getUrl();
        if (url == null) {
            url = BuildConfig.BASE_URL;
        }
        Intent share = new Intent(Intent.ACTION_SEND);
        share.setType("text/plain");
        share.putExtra(Intent.EXTRA_TEXT, url);
        startActivity(Intent.createChooser(share, getString(R.string.share_title)));
    }

    private void toast(int resId) {
        Toast.makeText(this, resId, Toast.LENGTH_LONG).show();
    }

    private String sanitizeFileName(String name) {
        if (name == null || name.trim().isEmpty()) {
            return "vestiubem-look";
        }
        String safe = name.trim().replaceAll("[\\\\/:*?\"<>|]", "_");
        if (safe.length() > 80) {
            safe = safe.substring(0, 80);
        }
        return safe;
    }

    private void saveBase64Internal(String dataUrl, String fileName) {
        if (dataUrl == null) {
            return;
        }
        imageExecutor.execute(() -> {
            try {
                int comma = dataUrl.indexOf(',');
                if (comma < 0) {
                    throw new IllegalArgumentException("Invalid data URL");
                }
                String meta = dataUrl.substring(5, comma);
                String mime = meta.split(";")[0];
                byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
                if (extension == null) {
                    extension = "png";
                }
                String safeName = sanitizeFileName(fileName);
                if (!safeName.toLowerCase(Locale.ROOT).endsWith("." + extension)) {
                    safeName = safeName + "." + extension;
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                    values.put(MediaStore.Images.Media.RELATIVE_PATH,
                            Environment.DIRECTORY_PICTURES + "/VestiuBem");
                    Uri uri = getContentResolver().insert(
                            MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        throw new IllegalStateException("MediaStore insert failed");
                    }
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) {
                            throw new IllegalStateException("Cannot open output stream");
                        }
                        os.write(bytes);
                    }
                } else {
                    Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bitmap == null) {
                        throw new IllegalStateException("Cannot decode image");
                    }
                    String saved = MediaStore.Images.Media.insertImage(
                            getContentResolver(), bitmap, safeName, "VestiuBem");
                    bitmap.recycle();
                    if (saved == null) {
                        throw new IllegalStateException("MediaStore insert failed");
                    }
                    sendBroadcast(new Intent(
                            Intent.ACTION_MEDIA_SCANNER_SCAN_FILE, Uri.parse(saved)));
                }

                mainHandler.post(() -> toast(R.string.image_saved));
            } catch (Exception e) {
                mainHandler.post(() -> toast(R.string.image_save_failed));
            }
        });
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        getMenuInflater().inflate(R.menu.main_menu, menu);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(@NonNull MenuItem item) {
        int id = item.getItemId();
        if (id == R.id.action_refresh) {
            hideOffline();
            webView.reload();
            return true;
        }
        if (id == R.id.action_share) {
            shareCurrentPage();
            return true;
        }
        if (id == R.id.action_privacy) {
            openExternal(Uri.parse(BuildConfig.PRIVACY_URL));
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            if (webView.getParent() instanceof android.view.ViewGroup) {
                ((android.view.ViewGroup) webView.getParent()).removeView(webView);
            }
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        if (imageExecutor != null) {
            imageExecutor.shutdownNow();
        }
        super.onDestroy();
    }

    private class VbWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return handleUri(request.getUrl());
        }

        @SuppressWarnings("deprecation")
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUri(Uri.parse(url));
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            hideOffline();
            progressBar.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            progressBar.setVisibility(View.GONE);
            swipeRefresh.setRefreshing(false);
            view.evaluateJavascript(JS_INTERCEPT_DOWNLOADS, null);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame()) {
                showOffline();
            }
        }

        @Override
        public void onReceivedSslError(WebView view,
                                       android.webkit.SslErrorHandler handler,
                                       android.net.http.SslError error) {
            handler.cancel();
            toast(R.string.ssl_error);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view.getParent() instanceof android.view.ViewGroup) {
                ((android.view.ViewGroup) view.getParent()).removeView(view);
            }
            view.destroy();
            recreate();
            return true;
        }
    }

    private class VbWebChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            super.onProgressChanged(view, newProgress);
            progressBar.setProgress(newProgress);
            if (newProgress >= 100) {
                progressBar.setVisibility(View.GONE);
                swipeRefresh.setRefreshing(false);
            } else {
                progressBar.setVisibility(View.VISIBLE);
            }
        }

        @Override
        public boolean onShowFileChooser(WebView webView,
                                         ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
            }
            filePathCallback = callback;

            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                    == PackageManager.PERMISSION_GRANTED) {
                launchFileChooser();
            } else {
                cameraPermissionLauncher.launch(Manifest.permission.CAMERA);
            }
            return true;
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(() -> {
                Uri origin = request.getOrigin();
                if (origin != null && isInternalHost(origin.getHost())) {
                    request.grant(request.getResources());
                } else {
                    request.deny();
                }
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(
                String origin, GeolocationPermissions.Callback callback) {
            callback.invoke(origin, false, false);
        }
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void saveBase64Image(String dataUrl, String fileName) {
            if (dataUrl == null || !dataUrl.startsWith("data:image/")) {
                return;
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P
                    && ContextCompat.checkSelfPermission(MainActivity.this,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                pendingBase64 = dataUrl;
                pendingFileName = fileName;
                runOnUiThread(() -> storagePermissionLauncher.launch(
                        Manifest.permission.WRITE_EXTERNAL_STORAGE));
                return;
            }
            saveBase64Internal(dataUrl, fileName);
        }

        @JavascriptInterface
        public void shareCurrentPage() {
            runOnUiThread(MainActivity.this::shareCurrentPage);
        }
    }
}

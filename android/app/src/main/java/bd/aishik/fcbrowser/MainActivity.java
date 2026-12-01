package bd.aishik.fcbrowser;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.Collections;

/**
 * FC Browser — fc.bhata.gov.bd with the DSS Helper always on.
 * It is only a browser window for the government site: on every page start it adds the same helper the Chrome
 * extension and the fc.aishik.bd bookmark use (web/loader.js), so code, features and design are identical everywhere
 * and update by themselves. The login stays inside this app; nothing else is collected or sent.
 */
public class MainActivity extends Activity {
    static final String HOME = "https://fc.bhata.gov.bd/family-card/login";   // the Family Card portal (logged in: the site moves on by itself)
    static final String SITE = "fc.bhata.gov.bd";
    static final String EVERIFY = "everify.bdris.gov.bd";
    // e-verify (birth registration check) opens inside the app; the helper fills in the number and date (captcha stays yours)
    static final String INJECT_EV =
        "(function(){var s=document.createElement('script');s.src='https://fc.aishik.bd/everify.js';(document.head||document.documentElement).appendChild(s);})();";
    static final String INJECT =
        "(function(){if(window.top!==window||window.__dhInj)return;window.__dhInj=1;window.__DH_AUTO=true;window.__DH_APP=true;" +
        "var s=document.createElement('script');s.dataset.auto='1';" +
        "s.src='https://fc.aishik.bd/web/loader.js?t='+Date.now();" +
        "(document.head||document.documentElement).appendChild(s);})();";

    WebView web;
    boolean docStart = false;
    WebView printView;   // kept alive while printing

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUserAgentString(s.getUserAgentString() + " FCBrowser/1.0");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        // the helper starts at the very beginning of every fc.bhata.gov.bd page (like the extension)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, INJECT, Collections.singleton("https://" + SITE));
            WebViewCompat.addDocumentStartJavaScript(web, INJECT_EV, Collections.singleton("https://" + EVERIFY));
            docStart = true;
        }
        web.addJavascriptInterface(new Bridge(), "FCApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return openOutside(r.getUrl());
            }
            @Override
            public void onPageStarted(WebView v, String url, Bitmap icon) {
                if (!docStart && url != null && url.contains(SITE)) v.evaluateJavascript(INJECT, null);
                if (!docStart && url != null && url.contains(EVERIFY)) v.evaluateJavascript(INJECT_EV, null);
            }
            // a second chance after the page is loaded (the helper starts only once: window.__dhInj)
            @Override
            public void onPageFinished(WebView v, String url) {
                if (url != null && url.contains(SITE)) v.evaluateJavascript(INJECT, null);
            }
        });
        // new tabs (preview, everify): fc.bhata pages open here, everything else in the phone's browser
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView v, boolean dialog, boolean user, Message msg) {
                WebView tmp = new WebView(MainActivity.this);
                tmp.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView t, WebResourceRequest r) {
                        Uri u = r.getUrl();
                        if (!openOutside(u)) web.loadUrl(u.toString());
                        t.destroy();
                        return true;
                    }
                });
                ((WebView.WebViewTransport) msg.obj).setWebView(tmp);
                msg.sendToTarget();
                return true;
            }
        });

        if (state != null) web.restoreState(state); else web.loadUrl(HOME);
        Updater.check(this);   // a newer FC Browser? ask once, download, open the installer
    }

    /** true = opened outside (not an fc.bhata page) */
    boolean openOutside(Uri u) {
        String host = u.getHost();
        if (host == null || host.endsWith(SITE) || host.equals(EVERIFY) || "about".equals(u.getScheme()) || "blob".equals(u.getScheme())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no browser */ }
        return true;
    }

    class Bridge {
        /** the helper's print pages (A4 landscape list, forms) through Android's print system */
        @JavascriptInterface
        public void print(final String html) {
            runOnUiThread(() -> {
                printView = new WebView(MainActivity.this);
                printView.getSettings().setJavaScriptEnabled(false);
                printView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView v, String url) {
                        PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
                        PrintAttributes a = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape()).build();
                        pm.print("DSS Helper", v.createPrintDocumentAdapter("DSS Helper"), a);
                    }
                });
                printView.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", null);
            });
        }
        /** the helper saw an OTP box: wait for the next SMS (Android asks you before the app may read it) */
        @JavascriptInterface
        public void waitOtp() { runOnUiThread(() -> Otp.start(MainActivity.this)); }
        @JavascriptInterface
        public String version() { return "1.3"; }
    }

    @Override
    protected void onActivityResult(int req, int code, Intent data) {
        super.onActivityResult(req, code, data);
        Otp.result(req, code, data, web);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }
}

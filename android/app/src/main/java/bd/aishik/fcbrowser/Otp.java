package bd.aishik.fcbrowser;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;

import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * OTP from SMS, filled in for you — with your permission each time.
 * When the site shows an OTP box, the helper calls FCApp.waitOtp(). Android's SMS User Consent then waits up to
 * 5 minutes for the next SMS and asks "allow FC Browser to read this one message?". Only on "Allow" does the app
 * see that single SMS; it takes the 4–8 digit code and puts it in the OTP box. No SMS permission, nothing stored.
 */
class Otp {
    static final int REQ = 4711;
    static BroadcastReceiver receiver;

    static void start(final Activity a) {
        try {
            SmsRetriever.getClient(a).startSmsUserConsent(null);
            if (receiver != null) return;
            receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context ctx, Intent it) {
                    if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(it.getAction())) return;
                    Bundle x = it.getExtras();
                    if (x == null) return;
                    Status st = (Status) x.get(SmsRetriever.EXTRA_STATUS);
                    if (st == null || st.getStatusCode() != CommonStatusCodes.SUCCESS) return;
                    Intent consent = x.getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT);
                    if (consent == null) return;
                    try { a.startActivityForResult(consent, REQ); } catch (Exception e) { /* ignore */ }
                }
            };
            IntentFilter f = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
            if (Build.VERSION.SDK_INT >= 33) a.registerReceiver(receiver, f, SmsRetriever.SEND_PERMISSION, null, Context.RECEIVER_EXPORTED);
            else a.registerReceiver(receiver, f, SmsRetriever.SEND_PERMISSION, null);
        } catch (Exception e) { /* no Google Play services: the keyboard's suggestion still works */ }
    }

    /** from onActivityResult: the one SMS you allowed → its code into the OTP box */
    static void result(int req, int code, Intent data, WebView web) {
        if (req != REQ || code != Activity.RESULT_OK || data == null) return;
        String sms = data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE);
        if (sms == null) return;
        Matcher m = Pattern.compile("(?<!\\d)(\\d{4,8})(?!\\d)").matcher(sms);
        if (!m.find()) return;
        final String otp = m.group(1);
        web.evaluateJavascript("window.__dhFillOtp && window.__dhFillOtp('" + otp + "')", null);
    }
}

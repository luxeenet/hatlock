package com.luxeenet.hatlock.mdm;

import android.content.Context;
import android.content.SharedPreferences;

public final class ConfigStore {
    private static final String PREFS = "hatlock_mdm_config";
    private static final String KEY_API_URL = "api_url";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String KEY_BUSINESS_NAME = "business_name";
    private static final String KEY_BUSINESS_CONTACT = "business_contact";
    private static final String KEY_AGREEMENT_NUMBER = "agreement_number";
    private static final String KEY_IS_RESTRICTED = "is_restricted";
    private static final String KEY_LOCK_MESSAGE = "lock_message";
    private static final String KEY_ENROLLED = "enrolled";
    private static final String KEY_LAST_SYNC = "last_sync";

    public static final String DEFAULT_API_URL = "https://api.luxeenet.com";

    private ConfigStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String getApiUrl(Context ctx) {
        String url = prefs(ctx).getString(KEY_API_URL, DEFAULT_API_URL);
        if (url == null || url.trim().isEmpty()) {
            return DEFAULT_API_URL;
        }
        return url.trim().replaceAll("/+$", "");
    }

    public static void setApiUrl(Context ctx, String apiUrl) {
        if (apiUrl != null && !apiUrl.trim().isEmpty()) {
            prefs(ctx).edit().putString(KEY_API_URL, apiUrl.trim().replaceAll("/+$", "")).apply();
        }
    }

    public static String getDeviceId(Context ctx) {
        return prefs(ctx).getString(KEY_DEVICE_ID, "");
    }

    public static void setDeviceId(Context ctx, String deviceId) {
        if (deviceId != null) {
            prefs(ctx).edit().putString(KEY_DEVICE_ID, deviceId.trim()).apply();
        }
    }

    public static String getBusinessName(Context ctx) {
        return prefs(ctx).getString(KEY_BUSINESS_NAME, "HatLock Financed Device");
    }

    public static void setBusinessName(Context ctx, String name) {
        if (name != null) {
            prefs(ctx).edit().putString(KEY_BUSINESS_NAME, name).apply();
        }
    }

    public static String getBusinessContact(Context ctx) {
        return prefs(ctx).getString(KEY_BUSINESS_CONTACT, "+255 700 000 000");
    }

    public static void setBusinessContact(Context ctx, String contact) {
        if (contact != null) {
            prefs(ctx).edit().putString(KEY_BUSINESS_CONTACT, contact).apply();
        }
    }

    public static String getAgreementNumber(Context ctx) {
        return prefs(ctx).getString(KEY_AGREEMENT_NUMBER, "HATLOCK-SECURED");
    }

    public static void setAgreementNumber(Context ctx, String agreementNumber) {
        if (agreementNumber != null) {
            prefs(ctx).edit().putString(KEY_AGREEMENT_NUMBER, agreementNumber).apply();
        }
    }

    public static boolean isRestricted(Context ctx) {
        return prefs(ctx).getBoolean(KEY_IS_RESTRICTED, false);
    }

    public static void setRestricted(Context ctx, boolean restricted) {
        prefs(ctx).edit().putBoolean(KEY_IS_RESTRICTED, restricted).apply();
    }

    public static String getLockMessage(Context ctx) {
        return prefs(ctx).getString(KEY_LOCK_MESSAGE,
                "This device is temporarily restricted due to an overdue payment. Contact your financing provider to unlock.");
    }

    public static void setLockMessage(Context ctx, String message) {
        if (message != null && !message.trim().isEmpty()) {
            prefs(ctx).edit().putString(KEY_LOCK_MESSAGE, message).apply();
        }
    }

    public static boolean isEnrolled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_ENROLLED, false);
    }

    public static void setEnrolled(Context ctx, boolean enrolled) {
        prefs(ctx).edit().putBoolean(KEY_ENROLLED, enrolled).apply();
    }

    public static String getLastSync(Context ctx) {
        return prefs(ctx).getString(KEY_LAST_SYNC, "Never");
    }

    public static void setLastSync(Context ctx, String timestamp) {
        prefs(ctx).edit().putString(KEY_LAST_SYNC, timestamp).apply();
    }
}

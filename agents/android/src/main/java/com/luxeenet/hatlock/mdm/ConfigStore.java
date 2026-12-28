package com.luxeenet.hatlock.mdm;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;

public final class ConfigStore {
    private static final String PREFS = "hatlock_mdm_config";

    private static final String KEY_API_URL = "api_url";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String KEY_DEVICE_TOKEN = "device_token";
    private static final String KEY_PROVISIONING_TOKEN = "provisioning_token";
    private static final String KEY_SIGNING_PUB_KEY = "signing_pub_key";
    private static final String KEY_PUB_KEY_PINNED = "pub_key_pinned";
    private static final String KEY_OFFLINE_SECRET = "offline_unlock_secret";
    private static final String KEY_LAST_OFFLINE_COUNTER = "last_offline_counter";
    private static final String KEY_OFFLINE_OVERRIDE_UNTIL = "offline_override_until_ms";
    private static final String KEY_FAILED_OFFLINE_ATTEMPTS = "failed_offline_attempts";
    private static final String KEY_OFFLINE_LOCKOUT_UNTIL = "offline_lockout_until_ms";

    private static final String KEY_LAST_SERVER_TIME = "last_trusted_server_time_ms";
    private static final String KEY_LAST_ELAPSED_MS = "last_trusted_elapsed_ms";
    private static final String KEY_PAID_UNTIL = "paid_until_epoch_ms";
    private static final String KEY_GRACE_UNTIL = "grace_until_epoch_ms";
    private static final String KEY_CLOCK_TAMPERED = "clock_tampered";

    private static final String KEY_BUSINESS_NAME = "business_name";
    private static final String KEY_BUSINESS_CONTACT = "business_contact";
    private static final String KEY_AGREEMENT_NUMBER = "agreement_number";
    private static final String KEY_AGREEMENT_TYPE = "agreement_type";
    private static final String KEY_OUTSTANDING_BALANCE = "outstanding_balance_tzs";
    private static final String KEY_NEXT_DUE_AMOUNT = "next_due_amount_tzs";
    private static final String KEY_NEXT_DUE_DATE_ISO = "next_due_date_iso";
    private static final String KEY_PAYMENT_INSTRUCTIONS = "payment_instructions";
    private static final String KEY_FRP_ACCOUNTS = "frp_account_ids";
    private static final String KEY_LAST_SIM_OPERATOR = "last_sim_operator";

    private static final String KEY_IS_RESTRICTED = "is_restricted";
    private static final String KEY_IS_RELEASED = "is_released";
    private static final String KEY_LOCK_MESSAGE = "lock_message";
    private static final String KEY_ENROLLED = "enrolled";
    private static final String KEY_LAST_SYNC = "last_sync";
    private static final String KEY_LAST_SYNC_ERROR = "last_sync_error";
    private static final String KEY_LAST_NOTIF_DAY = "last_notif_day";

    public static final String DEFAULT_API_URL = "https://ido.luxeenet.com";

    private ConfigStore() {}

    // Always use Device Protected Storage so Direct Boot (LOCKED_BOOT_COMPLETED) reads lock state immediately
    private static SharedPreferences prefs(Context ctx) {
        Context storageCtx = ctx.createDeviceProtectedStorageContext();
        return storageCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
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

    public static String getDeviceToken(Context ctx) {
        return prefs(ctx).getString(KEY_DEVICE_TOKEN, "");
    }

    public static void setDeviceToken(Context ctx, String token) {
        if (token != null) {
            prefs(ctx).edit().putString(KEY_DEVICE_TOKEN, token.trim()).apply();
        }
    }

    public static String getProvisioningToken(Context ctx) {
        return prefs(ctx).getString(KEY_PROVISIONING_TOKEN, "");
    }

    public static void setProvisioningToken(Context ctx, String token) {
        if (token != null) {
            prefs(ctx).edit().putString(KEY_PROVISIONING_TOKEN, token.trim()).apply();
        }
    }

    public static String getSigningPublicKeySpki(Context ctx) {
        String stored = prefs(ctx).getString(KEY_SIGNING_PUB_KEY, "");
        if (stored != null && !stored.trim().isEmpty()) {
            return stored.trim();
        }
        return BuildConfig.DEFAULT_SIGNING_PUBLIC_KEY_SPKI;
    }

    // Pin signing public key once from trusted QR provisioning; refuse untrusted overwrites afterwards
    public static void pinSigningPublicKeySpki(Context ctx, String spki) {
        if (spki == null || spki.trim().isEmpty()) return;
        SharedPreferences p = prefs(ctx);
        if (!p.getBoolean(KEY_PUB_KEY_PINNED, false)) {
            p.edit()
                .putString(KEY_SIGNING_PUB_KEY, spki.trim())
                .putBoolean(KEY_PUB_KEY_PINNED, true)
                .apply();
        }
    }

    public static String getOfflineUnlockSecret(Context ctx) {
        return prefs(ctx).getString(KEY_OFFLINE_SECRET, "");
    }

    public static void setOfflineUnlockSecret(Context ctx, String secretHex) {
        if (secretHex != null && !secretHex.trim().isEmpty()) {
            prefs(ctx).edit().putString(KEY_OFFLINE_SECRET, secretHex.trim()).apply();
        }
    }

    public static int getLastOfflineCounter(Context ctx) {
        return prefs(ctx).getInt(KEY_LAST_OFFLINE_COUNTER, 0);
    }

    public static void setLastOfflineCounter(Context ctx, int counter) {
        prefs(ctx).edit().putInt(KEY_LAST_OFFLINE_COUNTER, counter).apply();
    }

    public static long getOfflineOverrideUntilMs(Context ctx) {
        return prefs(ctx).getLong(KEY_OFFLINE_OVERRIDE_UNTIL, 0L);
    }

    public static void setOfflineOverrideUntilMs(Context ctx, long epochMs) {
        prefs(ctx).edit().putLong(KEY_OFFLINE_OVERRIDE_UNTIL, epochMs).apply();
    }

    public static long getOfflineOverrideRemainingMs(Context ctx) {
        long until = getOfflineOverrideUntilMs(ctx);
        if (until <= 0L) return 0L;
        long now = getEffectiveNowMs(ctx);
        return Math.max(0L, until - now);
    }

    public static int getFailedOfflineAttempts(Context ctx) {
        return prefs(ctx).getInt(KEY_FAILED_OFFLINE_ATTEMPTS, 0);
    }

    public static void setFailedOfflineAttempts(Context ctx, int attempts) {
        prefs(ctx).edit().putInt(KEY_FAILED_OFFLINE_ATTEMPTS, attempts).apply();
    }

    public static long getOfflineLockoutUntilMs(Context ctx) {
        return prefs(ctx).getLong(KEY_OFFLINE_LOCKOUT_UNTIL, 0L);
    }

    public static void setOfflineLockoutUntilMs(Context ctx, long epochMs) {
        prefs(ctx).edit().putLong(KEY_OFFLINE_LOCKOUT_UNTIL, epochMs).apply();
    }

    public static long getLastTrustedServerTimeMs(Context ctx) {
        return prefs(ctx).getLong(KEY_LAST_SERVER_TIME, 0L);
    }

    public static void updateTrustedServerTime(Context ctx, long serverEpochMs) {
        prefs(ctx).edit()
            .putLong(KEY_LAST_SERVER_TIME, serverEpochMs)
            .putLong(KEY_LAST_ELAPSED_MS, SystemClock.elapsedRealtime())
            .putBoolean(KEY_CLOCK_TAMPERED, false)
            .apply();
    }

    // Returns tamper-resistant epoch ms combining monotonic elapsedRealtime with wall clock
    public static long getEffectiveNowMs(Context ctx) {
        long wallNow = System.currentTimeMillis();
        long lastServer = prefs(ctx).getLong(KEY_LAST_SERVER_TIME, 0L);
        long lastElapsed = prefs(ctx).getLong(KEY_LAST_ELAPSED_MS, 0L);
        if (lastServer <= 0L) {
            return wallNow;
        }

        long currentElapsed = SystemClock.elapsedRealtime();
        long monotonicNow;
        if (currentElapsed >= lastElapsed) {
            monotonicNow = lastServer + (currentElapsed - lastElapsed);
        } else {
            // Device rebooted: wall clock must not go backward behind lastServer
            monotonicNow = lastServer;
        }

        if (wallNow + 5 * 60 * 1000L < monotonicNow) {
            prefs(ctx).edit().putBoolean(KEY_CLOCK_TAMPERED, true).apply();
        }

        return Math.max(wallNow, monotonicNow);
    }

    public static boolean isClockTampered(Context ctx) {
        getEffectiveNowMs(ctx); // Refresh check
        return prefs(ctx).getBoolean(KEY_CLOCK_TAMPERED, false);
    }

    public static long getPaidUntilEpochMs(Context ctx) {
        return prefs(ctx).getLong(KEY_PAID_UNTIL, 0L);
    }

    public static void setPaidUntilEpochMs(Context ctx, long epochMs) {
        prefs(ctx).edit().putLong(KEY_PAID_UNTIL, epochMs).apply();
    }

    public static long getGraceUntilEpochMs(Context ctx) {
        return prefs(ctx).getLong(KEY_GRACE_UNTIL, 0L);
    }

    public static void setGraceUntilEpochMs(Context ctx, long epochMs) {
        prefs(ctx).edit().putLong(KEY_GRACE_UNTIL, epochMs).apply();
    }

    public static String getBusinessName(Context ctx) {
        return prefs(ctx).getString(KEY_BUSINESS_NAME, "ido Financed Device");
    }

    public static void setBusinessName(Context ctx, String name) {
        if (name != null) prefs(ctx).edit().putString(KEY_BUSINESS_NAME, name).apply();
    }

    public static String getBusinessContact(Context ctx) {
        return prefs(ctx).getString(KEY_BUSINESS_CONTACT, "+255 700 000 000");
    }

    public static void setBusinessContact(Context ctx, String contact) {
        if (contact != null) prefs(ctx).edit().putString(KEY_BUSINESS_CONTACT, contact).apply();
    }

    public static String getAgreementNumber(Context ctx) {
        return prefs(ctx).getString(KEY_AGREEMENT_NUMBER, "IDO-SECURED");
    }

    public static void setAgreementNumber(Context ctx, String agreementNumber) {
        if (agreementNumber != null) prefs(ctx).edit().putString(KEY_AGREEMENT_NUMBER, agreementNumber).apply();
    }

    public static String getAgreementType(Context ctx) {
        return prefs(ctx).getString(KEY_AGREEMENT_TYPE, "NONE");
    }

    public static void setAgreementType(Context ctx, String type) {
        if (type != null) prefs(ctx).edit().putString(KEY_AGREEMENT_TYPE, type).apply();
    }

    public static long getOutstandingBalanceTZS(Context ctx) {
        return prefs(ctx).getLong(KEY_OUTSTANDING_BALANCE, 0L);
    }

    public static void setOutstandingBalanceTZS(Context ctx, long amount) {
        prefs(ctx).edit().putLong(KEY_OUTSTANDING_BALANCE, amount).apply();
    }

    public static long getNextDueAmountTZS(Context ctx) {
        return prefs(ctx).getLong(KEY_NEXT_DUE_AMOUNT, 0L);
    }

    public static void setNextDueAmountTZS(Context ctx, long amount) {
        prefs(ctx).edit().putLong(KEY_NEXT_DUE_AMOUNT, amount).apply();
    }

    public static String getNextDueDateIso(Context ctx) {
        return prefs(ctx).getString(KEY_NEXT_DUE_DATE_ISO, "");
    }

    public static void setNextDueDateIso(Context ctx, String iso) {
        prefs(ctx).edit().putString(KEY_NEXT_DUE_DATE_ISO, iso != null ? iso : "").apply();
    }

    public static String getPaymentInstructions(Context ctx) {
        return prefs(ctx).getString(KEY_PAYMENT_INSTRUCTIONS, "Contact your financing provider to make a payment and unlock this device.");
    }

    public static void setPaymentInstructions(Context ctx, String instructions) {
        if (instructions != null && !instructions.trim().isEmpty()) {
            prefs(ctx).edit().putString(KEY_PAYMENT_INSTRUCTIONS, instructions).apply();
        }
    }

    public static String getFrpAccountIds(Context ctx) {
        return prefs(ctx).getString(KEY_FRP_ACCOUNTS, "");
    }

    public static void setFrpAccountIds(Context ctx, String csv) {
        prefs(ctx).edit().putString(KEY_FRP_ACCOUNTS, csv != null ? csv : "").apply();
    }

    public static String getLastSimOperator(Context ctx) {
        return prefs(ctx).getString(KEY_LAST_SIM_OPERATOR, "");
    }

    public static void setLastSimOperator(Context ctx, String simOperator) {
        if (simOperator != null && !simOperator.trim().isEmpty()) {
            prefs(ctx).edit().putString(KEY_LAST_SIM_OPERATOR, simOperator.trim()).apply();
        }
    }

    public static boolean isRestricted(Context ctx) {
        return prefs(ctx).getBoolean(KEY_IS_RESTRICTED, false);
    }

    public static void setRestricted(Context ctx, boolean restricted) {
        prefs(ctx).edit().putBoolean(KEY_IS_RESTRICTED, restricted).apply();
    }

    public static boolean isReleased(Context ctx) {
        return prefs(ctx).getBoolean(KEY_IS_RELEASED, false);
    }

    public static void setReleased(Context ctx, boolean released) {
        prefs(ctx).edit().putBoolean(KEY_IS_RELEASED, released).apply();
    }

    public static String getLockMessage(Context ctx) {
        return prefs(ctx).getString(
            KEY_LOCK_MESSAGE,
            "This device is temporarily restricted due to an overdue payment. Contact your financing provider to unlock."
        );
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

    public static String getLastSyncError(Context ctx) {
        return prefs(ctx).getString(KEY_LAST_SYNC_ERROR, "");
    }

    public static void setLastSyncError(Context ctx, String message) {
        prefs(ctx).edit().putString(KEY_LAST_SYNC_ERROR, message != null ? message : "").apply();
    }

    public static int getLastNotifDay(Context ctx) {
        return prefs(ctx).getInt(KEY_LAST_NOTIF_DAY, -1);
    }

    public static void setLastNotifDay(Context ctx, int dayOfYear) {
        prefs(ctx).edit().putInt(KEY_LAST_NOTIF_DAY, dayOfYear).apply();
    }
}

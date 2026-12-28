package com.luxeenet.hatlock.mdm;

import android.app.KeyguardManager;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public final class SyncEngine {
    private static final String TAG = "HatLockSync";
    public static final String ACTION_STATUS_UPDATED = "com.luxeenet.hatlock.mdm.ACTION_STATUS_UPDATED";
    public static final String AGENT_VERSION = "2.1.0";

    private SyncEngine() {}

    public static synchronized boolean runSyncCycle(Context ctx) {
        if (ConfigStore.isReleased(ctx)) {
            PolicyEnforcer.applyPolicies(ctx, false);
            return true;
        }

        String deviceId = ConfigStore.getDeviceId(ctx);
        String apiUrl = ConfigStore.getApiUrl(ctx);
        if (deviceId == null || deviceId.isEmpty() || apiUrl == null || apiUrl.isEmpty()) {
            return false;
        }

        boolean wasLocked = PolicyEnforcer.shouldBeLocked(ctx);

        try {
            String deviceToken = ConfigStore.getDeviceToken(ctx);
            if (!ConfigStore.isEnrolled(ctx) || deviceToken == null || deviceToken.isEmpty()) {
                enrollDpc(ctx, apiUrl, deviceId);
                deviceToken = ConfigStore.getDeviceToken(ctx);
            }

            // Re-check policy offline first in case grace period expired while disconnected
            TamperDetector.Report tamper = TamperDetector.inspect(ctx);

            String hbBody = sendHeartbeat(ctx, apiUrl, deviceId, deviceToken, tamper);
            if (hbBody != null && !hbBody.isEmpty()) {
                JSONObject hbJson = new JSONObject(hbBody);
                JSONObject signedPolicy = hbJson.optJSONObject("signedPolicy");
                if (signedPolicy != null) {
                    applyVerifiedPolicy(ctx, deviceId, signedPolicy);
                }
                acknowledgePendingCommands(apiUrl, deviceId, deviceToken, hbJson.optJSONArray("pendingCommands"));
            } else {
                // Fallback explicit signed policy fetch
                String policyResp = httpGet(apiUrl + "/api/v1/mdm/android/policy/" + deviceId, deviceToken);
                if (policyResp != null && !policyResp.isEmpty()) {
                    applyVerifiedPolicy(ctx, deviceId, new JSONObject(policyResp));
                }
            }

            String now = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date());
            ConfigStore.setLastSync(ctx, now);
            ConfigStore.setLastSyncError(ctx, "");

            boolean isLockedNow = PolicyEnforcer.shouldBeLocked(ctx);
            PolicyEnforcer.applyPolicies(ctx, isLockedNow && !wasLocked);

            broadcastStatusUpdated(ctx);
            return true;
        } catch (Exception e) {
            String errMsg = e.getMessage() != null && !e.getMessage().isEmpty()
                ? e.getMessage()
                : e.getClass().getSimpleName();
            if (errMsg.toLowerCase(Locale.US).contains("unable to resolve host")
                || errMsg.toLowerCase(Locale.US).contains("failed to connect")
                || errMsg.toLowerCase(Locale.US).contains("network is unreachable")) {
                errMsg = "No internet connection";
            }
            ConfigStore.setLastSyncError(ctx, errMsg);
            Log.w(TAG, "Sync cycle error: " + errMsg);
            // Even when offline, still enforce offline grace-expiry auto-lock!
            boolean isLockedNow = PolicyEnforcer.shouldBeLocked(ctx);
            PolicyEnforcer.applyPolicies(ctx, isLockedNow && !wasLocked);
            broadcastStatusUpdated(ctx);
            return false;
        }
    }

    private static void enrollDpc(Context ctx, String apiUrl, String deviceId) throws Exception {
        String androidId = Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ANDROID_ID);
        DevicePolicyManager dpm = (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
        boolean isOwner = dpm != null && dpm.isDeviceOwnerApp(ctx.getPackageName());

        String serial = "";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && isOwner) {
                serial = Build.getSerial();
            }
        } catch (Exception ignored) {}
        if (serial == null || serial.isEmpty() || "unknown".equalsIgnoreCase(serial)) {
            serial = (androidId != null && !androidId.isEmpty()) ? androidId : deviceId;
        }

        JSONObject payload = new JSONObject();
        payload.put("deviceId", deviceId);
        payload.put("serialNumber", serial);
        payload.put("androidId", androidId != null ? androidId : "");
        payload.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "Android");
        payload.put("model", Build.MODEL != null ? Build.MODEL : "Smartphone");
        payload.put("osVersion", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "15.0");
        payload.put("agentVersion", AGENT_VERSION);
        payload.put("hardwareKeystoreSupported", true);
        payload.put("screenLockActive", isScreenLockEnabled(ctx));
        payload.put("clientType", "ANDROID_DPC");
        payload.put("isDeviceOwner", isOwner);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Build.VERSION.SECURITY_PATCH != null) {
            payload.put("securityPatchLevel", Build.VERSION.SECURITY_PATCH);
        }
        String provToken = ConfigStore.getProvisioningToken(ctx);
        if (provToken != null && !provToken.isEmpty()) {
            payload.put("provisioningToken", provToken);
        }

        String resp = httpPostJson(apiUrl + "/api/v1/mdm/android/enroll", payload.toString(), ConfigStore.getDeviceToken(ctx));
        if (resp == null || resp.isEmpty()) return;

        JSONObject json = new JSONObject(resp);
        if (!"ENROLLED".equals(json.optString("status"))) return;

        String newToken = json.optString("deviceToken", "");
        if (!newToken.isEmpty()) {
            ConfigStore.setDeviceToken(ctx, newToken);
        }

        String offlineSecret = json.optString("offlineUnlockSecret", "");
        if (!offlineSecret.isEmpty()) {
            ConfigStore.setOfflineUnlockSecret(ctx, offlineSecret);
        }

        String spki = json.optString("signingPublicKeySpki", "");
        if (!spki.isEmpty()) {
            ConfigStore.pinSigningPublicKeySpki(ctx, spki);
        }

        JSONObject signedPolicy = json.optJSONObject("signedPolicy");
        if (signedPolicy != null) {
            applyVerifiedPolicy(ctx, deviceId, signedPolicy);
        }

        ConfigStore.setEnrolled(ctx, true);
        Log.i(TAG, "Android DPC enrolled successfully (DO=" + isOwner + ")");
    }

    private static String sendHeartbeat(
        Context ctx,
        String apiUrl,
        String deviceId,
        String deviceToken,
        TamperDetector.Report tamper
    ) throws Exception {
        DevicePolicyManager dpm = (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
        boolean isOwner = dpm != null && dpm.isDeviceOwnerApp(ctx.getPackageName());

        JSONObject payload = new JSONObject();
        payload.put("deviceId", deviceId);
        payload.put("batteryLevel", getBatteryPercent(ctx));
        payload.put("screenLockEnabled", isScreenLockEnabled(ctx));
        payload.put("tamperDetected", tamper.anyTamper);
        payload.put("tamperReason", tamper.reason);
        payload.put("isRestricted", PolicyEnforcer.shouldBeLocked(ctx));
        payload.put("agentVersion", AGENT_VERSION);
        payload.put("osVersion", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "15.0");
        payload.put("isDeviceOwner", isOwner);
        payload.put("simOperator", tamper.simOperator);
        payload.put("rootDetected", tamper.rootDetected);
        payload.put("adbEnabled", tamper.adbEnabled);
        payload.put("clockTampered", tamper.clockTampered);
        payload.put("offlineLockActive", !ConfigStore.isRestricted(ctx) && PolicyEnforcer.shouldBeLocked(ctx));
        payload.put("lastOfflineCounter", ConfigStore.getLastOfflineCounter(ctx));
        payload.put("offlineOverrideActive", ConfigStore.getOfflineOverrideRemainingMs(ctx) > 0L);

        return httpPostJson(apiUrl + "/api/v1/mdm/android/heartbeat", payload.toString(), deviceToken);
    }

    private static void applyVerifiedPolicy(Context ctx, String localDeviceId, JSONObject signedContainer) {
        String policyJson = signedContainer.optString("policyJson", "");
        String signature = signedContainer.optString("signature", "");
        String spki = ConfigStore.getSigningPublicKeySpki(ctx);

        // ZERO-LOOPHOLE CHECK: Reject unsigned or forged policy payloads!
        if (!CryptoVerifier.verifyPolicySignature(policyJson, signature, spki)) {
            ConfigStore.setLastSyncError(ctx, "Policy signature invalid");
            Log.e(TAG, "REJECTED unsigned or invalidly signed Android policy payload!");
            return;
        }

        try {
            JSONObject policy = new JSONObject(policyJson);

            // Bind check: reject policies issued for another device
            String policyDeviceId = policy.optString("deviceId", "");
            if (!localDeviceId.equals(policyDeviceId)) {
                Log.e(TAG, "REJECTED policy for mismatched deviceId: " + policyDeviceId);
                return;
            }

            // Anti-replay check: reject stale policies older than last trusted server timestamp
            long serverTime = policy.optLong("serverTimeEpochMs", 0L);
            long lastTrusted = ConfigStore.getLastTrustedServerTimeMs(ctx);
            if (lastTrusted > 0L && serverTime + 60_000L < lastTrusted) {
                Log.e(TAG, "REJECTED stale replayed policy (serverTime < lastTrusted)");
                return;
            }

            if (serverTime > 0L) {
                ConfigStore.updateTrustedServerTime(ctx, serverTime);
            }

            boolean isReleased = policy.optBoolean("isReleased", false);
            boolean isRestricted = policy.optBoolean("isRestricted", false);

            ConfigStore.setReleased(ctx, isReleased);
            ConfigStore.setRestricted(ctx, isRestricted);

            if (!policy.isNull("paidUntilEpochMs")) {
                ConfigStore.setPaidUntilEpochMs(ctx, policy.optLong("paidUntilEpochMs", 0L));
            } else {
                ConfigStore.setPaidUntilEpochMs(ctx, 0L);
            }

            if (!policy.isNull("graceUntilEpochMs")) {
                ConfigStore.setGraceUntilEpochMs(ctx, policy.optLong("graceUntilEpochMs", 0L));
            } else {
                ConfigStore.setGraceUntilEpochMs(ctx, 0L);
            }

            ConfigStore.setAgreementNumber(ctx, policy.optString("agreementNumber", ConfigStore.getAgreementNumber(ctx)));
            ConfigStore.setAgreementType(ctx, policy.optString("agreementType", "NONE"));
            ConfigStore.setBusinessName(ctx, policy.optString("businessName", ConfigStore.getBusinessName(ctx)));
            ConfigStore.setBusinessContact(ctx, policy.optString("businessContact", ConfigStore.getBusinessContact(ctx)));
            ConfigStore.setOutstandingBalanceTZS(ctx, policy.optLong("outstandingBalanceTZS", 0L));
            ConfigStore.setNextDueAmountTZS(ctx, policy.optLong("nextDueAmountTZS", 0L));
            ConfigStore.setNextDueDateIso(ctx, policy.optString("nextDueDateIso", ""));
            ConfigStore.setPaymentInstructions(ctx, policy.optString("paymentInstructions", ConfigStore.getPaymentInstructions(ctx)));
            ConfigStore.setLockMessage(ctx, policy.optString("lockScreenInfo", ConfigStore.getLockMessage(ctx)));

            JSONArray frp = policy.optJSONArray("frpGoogleAccountIds");
            if (frp != null) {
                StringBuilder csv = new StringBuilder();
                for (int i = 0; i < frp.length(); i++) {
                    String id = frp.optString(i, "").trim();
                    if (!id.isEmpty()) {
                        if (csv.length() > 0) csv.append(",");
                        csv.append(id);
                    }
                }
                ConfigStore.setFrpAccountIds(ctx, csv.toString());
            }

            // If server sends a fresh signed active unlock, clear any temporary offline override
            if (!isRestricted) {
                ConfigStore.setOfflineOverrideUntilMs(ctx, 0L);
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed parsing verified policy: " + e.getMessage());
        }
    }

    private static void acknowledgePendingCommands(String apiUrl, String deviceId, String deviceToken, JSONArray cmds) {
        if (cmds == null || cmds.length() == 0 || deviceToken == null || deviceToken.isEmpty()) return;
        for (int i = 0; i < cmds.length(); i++) {
            JSONObject c = cmds.optJSONObject(i);
            if (c == null) continue;
            String cmdId = c.optString("id", "");
            String type = c.optString("type", "");
            if (cmdId.isEmpty()) continue;
            if (!"RESTRICT".equals(type) && !"UNRESTRICT".equals(type)) continue;
            try {
                JSONObject ack = new JSONObject();
                ack.put("commandId", cmdId);
                ack.put("deviceId", deviceId);
                ack.put("success", true);
                httpPostJson(apiUrl + "/api/v1/mdm/android/acknowledge", ack.toString(), deviceToken);
            } catch (Exception e) {
                Log.w(TAG, "Ack failed for command " + cmdId + ": " + e.getMessage());
            }
        }
    }

    private static void broadcastStatusUpdated(Context ctx) {
        Intent statusIntent = new Intent(ACTION_STATUS_UPDATED);
        statusIntent.setPackage(ctx.getPackageName());
        ctx.sendBroadcast(statusIntent);
    }

    private static boolean isScreenLockEnabled(Context ctx) {
        try {
            KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
            return km != null && km.isDeviceSecure();
        } catch (Exception ignored) {
            return false;
        }
    }

    private static int getBatteryPercent(Context ctx) {
        try {
            Intent battery = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (battery == null) return 100;
            int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
            int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
            if (level < 0 || scale <= 0) return 100;
            return Math.round((level * 100f) / scale);
        } catch (Exception ignored) {
            return 100;
        }
    }

    private static String httpGet(String urlStr, String bearerToken) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        if (bearerToken != null && !bearerToken.isEmpty()) {
            conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
        }
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        int code = conn.getResponseCode();
        if (code >= 200 && code < 300) {
            String result = readStream(conn);
            conn.disconnect();
            return result;
        }
        conn.disconnect();
        throw new Exception("HTTP " + code);
    }

    private static String httpPostJson(String urlStr, String jsonBody, String bearerToken) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("POST");
        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
        if (bearerToken != null && !bearerToken.isEmpty()) {
            conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
        }
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        conn.setDoOutput(true);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(jsonBody.getBytes(StandardCharsets.UTF_8));
        }
        int code = conn.getResponseCode();
        if (code >= 200 && code < 300) {
            String result = readStream(conn);
            conn.disconnect();
            return result;
        }
        conn.disconnect();
        throw new Exception("HTTP " + code);
    }

    private static String readStream(HttpURLConnection conn) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }
}

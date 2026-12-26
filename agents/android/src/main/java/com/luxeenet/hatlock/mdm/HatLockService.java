package com.luxeenet.hatlock.mdm;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.IBinder;
import android.os.UserManager;
import android.provider.Settings;
import android.util.Log;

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
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class HatLockService extends Service {
    private static final String TAG = "HatLockService";
    private static final String CHANNEL_ID = "hatlock_protection_channel";
    private static final int NOTIFICATION_ID = 1001;

    public static final String ACTION_SYNC_NOW = "com.luxeenet.hatlock.mdm.ACTION_SYNC_NOW";
    public static final String ACTION_UNLOCK_BROADCAST = "com.luxeenet.hatlock.mdm.ACTION_UNLOCK";
    public static final String ACTION_STATUS_UPDATED = "com.luxeenet.hatlock.mdm.ACTION_STATUS_UPDATED";

    private ScheduledExecutorService scheduler;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification("HatLock protection active"));

        scheduler = Executors.newSingleThreadScheduledExecutor();
        scheduler.scheduleWithFixedDelay(this::runSyncCycle, 2, 30, TimeUnit.SECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_SYNC_NOW.equals(intent.getAction()) && scheduler != null) {
            scheduler.execute(this::runSyncCycle);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (scheduler != null) {
            scheduler.shutdownNow();
            scheduler = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void runSyncCycle() {
        String deviceId = ConfigStore.getDeviceId(this);
        String apiUrl = ConfigStore.getApiUrl(this);
        if (deviceId == null || deviceId.isEmpty() || apiUrl == null || apiUrl.isEmpty()) {
            return;
        }

        try {
            if (!ConfigStore.isEnrolled(this)) {
                enrollDevice(apiUrl, deviceId);
            }

            sendHeartbeat(apiUrl, deviceId);
            syncPolicy(apiUrl, deviceId);

            String now = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date());
            ConfigStore.setLastSync(this, now);

            Intent statusIntent = new Intent(ACTION_STATUS_UPDATED);
            statusIntent.setPackage(getPackageName());
            sendBroadcast(statusIntent);
        } catch (Exception e) {
            Log.w(TAG, "Sync cycle error: " + e.getMessage());
        }
    }

    private void enrollDevice(String apiUrl, String deviceId) throws Exception {
        String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        JSONObject payload = new JSONObject();
        payload.put("deviceId", deviceId);
        payload.put("serialNumber", Build.SERIAL != null && !Build.SERIAL.equals(Build.UNKNOWN) ? Build.SERIAL : (androidId != null ? androidId : deviceId));
        payload.put("androidId", androidId != null ? androidId : "");
        payload.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "Android");
        payload.put("model", Build.MODEL != null ? Build.MODEL : "Smartphone");
        payload.put("osVersion", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "14.0");
        payload.put("agentVersion", "1.0.0");
        payload.put("hardwareKeystoreSupported", true);
        payload.put("screenLockActive", isScreenLockEnabled());

        String resp = httpPostJson(apiUrl + "/api/v1/mdm/android/enroll", payload.toString());
        if (resp != null && resp.contains("ENROLLED")) {
            ConfigStore.setEnrolled(this, true);
            Log.i(TAG, "Device enrolled with HatLock Cloud");
        }
    }

    private void sendHeartbeat(String apiUrl, String deviceId) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("deviceId", deviceId);
        payload.put("batteryLevel", getBatteryPercent());
        payload.put("screenLockEnabled", isScreenLockEnabled());
        payload.put("tamperDetected", false);
        payload.put("isRestricted", ConfigStore.isRestricted(this));

        httpPostJson(apiUrl + "/api/v1/mdm/android/heartbeat", payload.toString());
    }

    private void syncPolicy(String apiUrl, String deviceId) throws Exception {
        String body = httpGet(apiUrl + "/api/v1/mdm/android/policy/" + deviceId);
        if (body == null || body.isEmpty()) return;

        JSONObject json = new JSONObject(body);
        boolean shouldRestrict = json.optBoolean("isRestricted", false);
        JSONObject policies = json.optJSONObject("policies");
        if (policies != null) {
            String lockInfo = policies.optString("lockScreenInfo", "");
            if (!lockInfo.isEmpty()) {
                ConfigStore.setLockMessage(this, lockInfo);
            }
            applyDeviceOwnerPolicies(policies);
        }

        boolean wasRestricted = ConfigStore.isRestricted(this);
        ConfigStore.setRestricted(this, shouldRestrict);

        if (shouldRestrict) {
            launchLockScreen();
            if (!wasRestricted) {
                lockNowIfPermitted();
            }
        } else if (wasRestricted) {
            Intent unlockIntent = new Intent(ACTION_UNLOCK_BROADCAST);
            unlockIntent.setPackage(getPackageName());
            sendBroadcast(unlockIntent);
        }
    }

    private void applyDeviceOwnerPolicies(JSONObject policies) {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (dpm == null || !dpm.isDeviceOwnerApp(getPackageName())) {
            return;
        }
        ComponentName admin = HatLockDeviceAdminReceiver.getComponentName(this);
        try {
            if (policies.optBoolean("disallowFactoryReset", true)) {
                dpm.addUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET);
            }
            if (policies.optBoolean("disallowSafeBoot", true)) {
                dpm.addUserRestriction(admin, UserManager.DISALLOW_SAFE_BOOT);
            }
            if (policies.optBoolean("disallowUsbFileTransfer", false)) {
                dpm.addUserRestriction(admin, UserManager.DISALLOW_USB_FILE_TRANSFER);
            } else {
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_USB_FILE_TRANSFER);
            }
            dpm.setCameraDisabled(admin, policies.optBoolean("disallowCamera", false));
            String lockInfo = policies.optString("lockScreenInfo", "");
            if (!lockInfo.isEmpty()) {
                dpm.setDeviceOwnerLockScreenInfo(admin, lockInfo);
            }
        } catch (Exception e) {
            Log.w(TAG, "Policy enforcement note: " + e.getMessage());
        }
    }

    private void lockNowIfPermitted() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        ComponentName admin = HatLockDeviceAdminReceiver.getComponentName(this);
        if (dpm != null && dpm.isAdminActive(admin)) {
            try {
                dpm.lockNow();
            } catch (Exception e) {
                Log.w(TAG, "lockNow failed: " + e.getMessage());
            }
        }
    }

    private void launchLockScreen() {
        Intent lockIntent = new Intent(this, LockScreenActivity.class);
        lockIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(lockIntent);
    }

    private boolean isScreenLockEnabled() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    private int getBatteryPercent() {
        Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery == null) return 100;
        int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
        if (level < 0 || scale <= 0) return 100;
        return Math.round((level * 100f) / scale);
    }

    private String httpGet(String urlStr) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            conn.disconnect();
            return null;
        }
        String result = readStream(conn);
        conn.disconnect();
        return result;
    }

    private String httpPostJson(String urlStr, String jsonBody) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("POST");
        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        conn.setDoOutput(true);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(jsonBody.getBytes(StandardCharsets.UTF_8));
        }
        int code = conn.getResponseCode();
        String result = (code >= 200 && code < 300) ? readStream(conn) : null;
        conn.disconnect();
        return result;
    }

    private String readStream(HttpURLConnection conn) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "HatLock Device Protection",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Keeps HatLock financing protection synced.");
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setContentTitle("HatLock Enterprise")
                .setContentText(text)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setOngoing(true)
                .build();
    }
}

package com.luxeenet.hatlock.mdm;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private TextView statusText;
    private EditText deviceIdInput;
    private EditText apiUrlInput;

    private final BroadcastReceiver statusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refreshStatusUi();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handleDeepLink(getIntent());

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#0b0f19"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 64, 48, 64);

        TextView badge = new TextView(this);
        badge.setText("HATLOCK PRO • ANDROID ENTERPRISE");
        badge.setTextColor(Color.parseColor("#34d399"));
        badge.setTextSize(12);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView title = new TextView(this);
        title.setText("HatLock Device Protection");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 16, 0, 24);
        root.addView(title);

        statusText = new TextView(this);
        statusText.setTextColor(Color.parseColor("#cbd5e1"));
        statusText.setBackgroundColor(Color.parseColor("#121927"));
        statusText.setTextSize(13);
        statusText.setPadding(32, 32, 32, 32);
        root.addView(statusText);

        TextView idLabel = new TextView(this);
        idLabel.setText("Device ID (UUID)");
        idLabel.setTextColor(Color.parseColor("#94a3b8"));
        idLabel.setTextSize(12);
        idLabel.setPadding(0, 32, 0, 8);
        root.addView(idLabel);

        deviceIdInput = new EditText(this);
        deviceIdInput.setText(ConfigStore.getDeviceId(this));
        deviceIdInput.setHint("Paste deviceId from HatLock Dashboard");
        deviceIdInput.setTextColor(Color.WHITE);
        deviceIdInput.setHintTextColor(Color.parseColor("#64748b"));
        deviceIdInput.setBackgroundColor(Color.parseColor("#121927"));
        deviceIdInput.setPadding(24, 24, 24, 24);
        deviceIdInput.setInputType(InputType.TYPE_CLASS_TEXT);
        root.addView(deviceIdInput);

        TextView urlLabel = new TextView(this);
        urlLabel.setText("API Server URL");
        urlLabel.setTextColor(Color.parseColor("#94a3b8"));
        urlLabel.setTextSize(12);
        urlLabel.setPadding(0, 24, 0, 8);
        root.addView(urlLabel);

        apiUrlInput = new EditText(this);
        apiUrlInput.setText(ConfigStore.getApiUrl(this));
        apiUrlInput.setTextColor(Color.WHITE);
        apiUrlInput.setBackgroundColor(Color.parseColor("#121927"));
        apiUrlInput.setPadding(24, 24, 24, 24);
        apiUrlInput.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        root.addView(apiUrlInput);

        Button saveAndSyncBtn = new Button(this);
        saveAndSyncBtn.setText("Save & Sync Protection Now");
        saveAndSyncBtn.setTextColor(Color.parseColor("#0b0f19"));
        saveAndSyncBtn.setBackgroundColor(Color.parseColor("#10b981"));
        LinearLayout.LayoutParams btnParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        btnParams.setMargins(0, 32, 0, 16);
        saveAndSyncBtn.setLayoutParams(btnParams);
        saveAndSyncBtn.setOnClickListener(v -> {
            String devId = deviceIdInput.getText().toString().trim();
            String url = apiUrlInput.getText().toString().trim();
            if (devId.isEmpty()) {
                Toast.makeText(this, "Enter a valid Device ID", Toast.LENGTH_SHORT).show();
                return;
            }
            ConfigStore.setDeviceId(this, devId);
            if (!url.isEmpty()) ConfigStore.setApiUrl(this, url);
            startWatchdog(true);
            refreshStatusUi();
            Toast.makeText(this, "Syncing with HatLock Cloud...", Toast.LENGTH_SHORT).show();
        });
        root.addView(saveAndSyncBtn);

        Button adminBtn = new Button(this);
        adminBtn.setText("Enable Device Admin");
        adminBtn.setTextColor(Color.WHITE);
        adminBtn.setBackgroundColor(Color.parseColor("#334155"));
        adminBtn.setOnClickListener(v -> {
            Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
            intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, HatLockDeviceAdminReceiver.getComponentName(this));
            intent.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                    "Required for HatLock device financing protection.");
            startActivity(intent);
        });
        root.addView(adminBtn);

        scroll.addView(root);
        setContentView(scroll);

        startWatchdog(false);
        refreshStatusUi();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleDeepLink(intent);
        if (deviceIdInput != null) deviceIdInput.setText(ConfigStore.getDeviceId(this));
        if (apiUrlInput != null) apiUrlInput.setText(ConfigStore.getApiUrl(this));
        startWatchdog(true);
        refreshStatusUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatusUi();
        IntentFilter filter = new IntentFilter(HatLockService.ACTION_STATUS_UPDATED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(statusReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(statusReceiver, filter);
        }
    }

    @Override
    protected void onPause() {
        try {
            unregisterReceiver(statusReceiver);
        } catch (Exception ignored) {}
        super.onPause();
    }

    private void handleDeepLink(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        Uri data = intent.getData();
        if ("hatlock".equals(data.getScheme()) && "enroll".equals(data.getHost())) {
            String deviceId = data.getQueryParameter("deviceId");
            String apiUrl = data.getQueryParameter("apiUrl");
            if (deviceId != null && !deviceId.isEmpty()) {
                ConfigStore.setDeviceId(this, deviceId);
            }
            if (apiUrl != null && !apiUrl.isEmpty()) {
                ConfigStore.setApiUrl(this, apiUrl);
            }
        }
    }

    private void startWatchdog(boolean syncNow) {
        Intent svc = new Intent(this, HatLockService.class);
        if (syncNow) svc.setAction(HatLockService.ACTION_SYNC_NOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
    }

    private void refreshStatusUi() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        boolean isOwner = dpm != null && dpm.isDeviceOwnerApp(getPackageName());
        boolean isAdmin = dpm != null && dpm.isAdminActive(HatLockDeviceAdminReceiver.getComponentName(this));
        String deviceId = ConfigStore.getDeviceId(this);

        statusText.setText(
                "Device ID: " + (deviceId.isEmpty() ? "Not Configured" : deviceId) + "\n" +
                "API Server: " + ConfigStore.getApiUrl(this) + "\n" +
                "Device Owner: " + (isOwner ? "ACTIVE" : "Not Set (Sideloaded)") + "\n" +
                "Device Admin: " + (isAdmin ? "ENABLED" : "Disabled") + "\n" +
                "Enrolled: " + (ConfigStore.isEnrolled(this) ? "YES" : "Pending") + "\n" +
                "Status: " + (ConfigStore.isRestricted(this) ? "RESTRICTED (LOCKED)" : "Active (Unlocked)") + "\n" +
                "Last Sync: " + ConfigStore.getLastSync(this)
        );
    }
}

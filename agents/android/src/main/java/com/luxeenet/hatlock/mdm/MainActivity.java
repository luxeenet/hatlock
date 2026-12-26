package com.luxeenet.hatlock.mdm;

import android.app.Activity;
import android.app.AlertDialog;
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
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.NumberFormat;
import java.util.Locale;

public class MainActivity extends Activity {
    private TextView loanCardText;
    private TextView statusText;
    private LinearLayout manualSetupContainer;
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

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                v.setPadding(48 + bars.left, 48 + bars.top, 48 + bars.right, 48 + bars.bottom);
                return insets;
            });
        }

        TextView badge = new TextView(this);
        badge.setText("HATLOCK PRO • ANDROID ENTERPRISE v" + SyncEngine.AGENT_VERSION);
        badge.setTextColor(Color.parseColor("#34d399"));
        badge.setTextSize(12);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView title = new TextView(this);
        title.setText("HatLock Device Account");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 14, 0, 22);
        root.addView(title);

        // Watu-style Borrower Loan Dashboard Card
        loanCardText = new TextView(this);
        loanCardText.setTextColor(Color.parseColor("#f8fafc"));
        loanCardText.setBackgroundColor(Color.parseColor("#0f172a"));
        loanCardText.setTextSize(14);
        loanCardText.setPadding(32, 32, 32, 32);
        root.addView(loanCardText);

        View spacer1 = new View(this);
        spacer1.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 20));
        root.addView(spacer1);

        statusText = new TextView(this);
        statusText.setTextColor(Color.parseColor("#cbd5e1"));
        statusText.setBackgroundColor(Color.parseColor("#121927"));
        statusText.setTextSize(13);
        statusText.setPadding(32, 28, 32, 28);
        root.addView(statusText);

        Button syncBtn = makeButton("Sync Protection & Balance Now", "#10b981", "#0b0f19", v -> {
            HatLockSyncJobService.scheduleImmediate(this);
            startWatchdog(true);
            Toast.makeText(this, "Syncing with HatLock Cloud...", Toast.LENGTH_SHORT).show();
        });
        root.addView(syncBtn);

        Button offlineBtn = makeButton("Enter Offline Unlock Code", "#38bdf8", "#0b0f19", v -> showOfflineCodeDialog());
        root.addView(offlineBtn);

        // Manual setup fields — HIDDEN/LOCKED once Device Owner is active or already enrolled
        manualSetupContainer = new LinearLayout(this);
        manualSetupContainer.setOrientation(LinearLayout.VERTICAL);

        TextView idLabel = new TextView(this);
        idLabel.setText("Device ID (UUID)");
        idLabel.setTextColor(Color.parseColor("#94a3b8"));
        idLabel.setTextSize(12);
        idLabel.setPadding(0, 28, 0, 8);
        manualSetupContainer.addView(idLabel);

        deviceIdInput = new EditText(this);
        deviceIdInput.setText(ConfigStore.getDeviceId(this));
        deviceIdInput.setHint("Paste deviceId from HatLock Dashboard");
        deviceIdInput.setTextColor(Color.WHITE);
        deviceIdInput.setHintTextColor(Color.parseColor("#64748b"));
        deviceIdInput.setBackgroundColor(Color.parseColor("#121927"));
        deviceIdInput.setPadding(24, 24, 24, 24);
        deviceIdInput.setInputType(InputType.TYPE_CLASS_TEXT);
        manualSetupContainer.addView(deviceIdInput);

        TextView urlLabel = new TextView(this);
        urlLabel.setText("API Server URL");
        urlLabel.setTextColor(Color.parseColor("#94a3b8"));
        urlLabel.setTextSize(12);
        urlLabel.setPadding(0, 20, 0, 8);
        manualSetupContainer.addView(urlLabel);

        apiUrlInput = new EditText(this);
        apiUrlInput.setText(ConfigStore.getApiUrl(this));
        apiUrlInput.setTextColor(Color.WHITE);
        apiUrlInput.setBackgroundColor(Color.parseColor("#121927"));
        apiUrlInput.setPadding(24, 24, 24, 24);
        apiUrlInput.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        manualSetupContainer.addView(apiUrlInput);

        Button saveBtn = makeButton("Save Configuration & Enroll", "#334155", "#ffffff", v -> {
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
        });
        manualSetupContainer.addView(saveBtn);

        Button adminBtn = makeButton("Enable Device Admin", "#1e293b", "#cbd5e1", v -> {
            Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
            intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, HatLockDeviceAdminReceiver.getComponentName(this));
            intent.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                "Required for HatLock device financing protection.");
            startActivity(intent);
        });
        manualSetupContainer.addView(adminBtn);

        root.addView(manualSetupContainer);
        scroll.addView(root);
        setContentView(scroll);

        if (!ConfigStore.isReleased(this)) {
            HatLockSyncJobService.schedulePeriodic(this);
            startWatchdog(false);
        }
        refreshStatusUi();
    }

    private Button makeButton(String text, String bgHex, String fgHex, View.OnClickListener listener) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setTextColor(Color.parseColor(fgHex));
        btn.setBackgroundColor(Color.parseColor(bgHex));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(0, 18, 0, 0);
        btn.setLayoutParams(lp);
        btn.setOnClickListener(listener);
        return btn;
    }

    private void showOfflineCodeDialog() {
        EditText input = new EditText(this);
        input.setHint("XXXX-XXXX-XXXX");
        input.setInputType(InputType.TYPE_CLASS_PHONE);
        input.setGravity(Gravity.CENTER);

        new AlertDialog.Builder(this)
            .setTitle("Offline Unlock Code")
            .setMessage("Enter the 12-digit unlock voucher code provided by " + ConfigStore.getBusinessName(this) + ":")
            .setView(input)
            .setPositiveButton("Apply Code", (dialog, which) -> {
                CryptoVerifier.OfflineResult result = CryptoVerifier.verifyOfflineUnlockCode(this, input.getText().toString());
                Toast.makeText(this, result.message, Toast.LENGTH_LONG).show();
                if (result.valid) {
                    PolicyEnforcer.applyPolicies(this, false);
                }
                refreshStatusUi();
            })
            .setNegativeButton("Cancel", null)
            .show();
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
        if (PolicyEnforcer.shouldBeLocked(this)) {
            PolicyEnforcer.applyPolicies(this, false);
            return;
        }
        refreshStatusUi();
        IntentFilter filter = new IntentFilter(SyncEngine.ACTION_STATUS_UPDATED);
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
        // Refuse deep-link reconfiguration once Device Owner is active and already enrolled
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        boolean lockedConfig = dpm != null && dpm.isDeviceOwnerApp(getPackageName()) && ConfigStore.isEnrolled(this);
        if (lockedConfig) return;

        Uri data = intent.getData();
        if ("hatlock".equals(data.getScheme()) && "enroll".equals(data.getHost())) {
            String deviceId = data.getQueryParameter("deviceId");
            String apiUrl = data.getQueryParameter("apiUrl");
            String provToken = data.getQueryParameter("provisioningToken");
            if (deviceId != null && !deviceId.isEmpty()) ConfigStore.setDeviceId(this, deviceId);
            if (apiUrl != null && !apiUrl.isEmpty()) ConfigStore.setApiUrl(this, apiUrl);
            if (provToken != null && !provToken.isEmpty()) ConfigStore.setProvisioningToken(this, provToken);
        }
    }

    private void startWatchdog(boolean syncNow) {
        if (ConfigStore.isReleased(this)) return;
        try {
            Intent svc = new Intent(this, HatLockService.class);
            if (syncNow) svc.setAction(HatLockService.ACTION_SYNC_NOW);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception ignored) {
            HatLockSyncJobService.scheduleImmediate(this);
        }
    }

    private void refreshStatusUi() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        boolean isOwner = dpm != null && dpm.isDeviceOwnerApp(getPackageName());
        boolean isAdmin = dpm != null && dpm.isAdminActive(HatLockDeviceAdminReceiver.getComponentName(this));
        boolean enrolled = ConfigStore.isEnrolled(this);
        boolean released = ConfigStore.isReleased(this);
        boolean locked = PolicyEnforcer.shouldBeLocked(this);

        NumberFormat nf = NumberFormat.getIntegerInstance(Locale.US);
        String nextDueDate = ConfigStore.getNextDueDateIso(this);
        String shortDate = nextDueDate.length() >= 10 ? nextDueDate.substring(0, 10) : "N/A";

        loanCardText.setText(
            "Organization: " + ConfigStore.getBusinessName(this) + "\n"
                + "Agreement: " + ConfigStore.getAgreementNumber(this) + "\n"
                + "Balance Remaining: TZS " + nf.format(ConfigStore.getOutstandingBalanceTZS(this)) + "\n"
                + "Next Instalment: TZS " + nf.format(ConfigStore.getNextDueAmountTZS(this)) + "\n"
                + "Next Due Date: " + shortDate + "\n"
                + "Support: " + ConfigStore.getBusinessContact(this)
        );

        String stateLabel = released
            ? "RELEASED (OWNED BY YOU)"
            : locked
                ? "RESTRICTED (LOCKED)"
                : "Active (Unlocked)";

        statusText.setText(
            "Device ID: " + (ConfigStore.getDeviceId(this).isEmpty() ? "Not Configured" : ConfigStore.getDeviceId(this)) + "\n"
                + "Device Owner: " + (isOwner ? "ACTIVE" : "Not Set") + "\n"
                + "Device Admin: " + (isAdmin ? "ENABLED" : "Disabled") + "\n"
                + "Enrolled: " + (enrolled ? "YES" : "Pending") + "\n"
                + "Status: " + stateLabel + "\n"
                + "Last Sync: " + ConfigStore.getLastSync(this)
        );

        // Hide configuration tampering controls once enrolled or Device Owner is active
        if (manualSetupContainer != null) {
            boolean hideSetup = (isOwner && enrolled) || released;
            manualSetupContainer.setVisibility(hideSetup ? View.GONE : View.VISIBLE);
        }
    }
}

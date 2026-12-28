package com.luxeenet.hatlock.mdm;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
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
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private TextView statusBadge;
    private LinearLayout financeCardBody;
    private LinearLayout diagnosticsCardBody;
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
        scroll.setBackgroundColor(Color.parseColor("#090D16"));
        scroll.setFillViewport(true);

        final LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int padH = UiKit.dp(this, 20);
        int padV = UiKit.dp(this, 24);
        root.setPadding(padH, padV, padH, padV);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                v.setPadding(padH + bars.left, UiKit.dp(this, 18) + bars.top, padH + bars.right, padV + bars.bottom);
                return insets;
            });
        }

        // Top Brand Header
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        hlp.setMargins(0, 0, 0, UiKit.dp(this, 18));
        header.setLayoutParams(hlp);

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_launcher_ido);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(UiKit.dp(this, 36), UiKit.dp(this, 36));
        iconLp.setMargins(0, 0, UiKit.dp(this, 12), 0);
        icon.setLayoutParams(iconLp);
        header.addView(icon);

        LinearLayout titleWrap = new LinearLayout(this);
        titleWrap.setOrientation(LinearLayout.VERTICAL);
        titleWrap.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView brandTitle = new TextView(this);
        brandTitle.setText("ido");
        brandTitle.setTextColor(Color.WHITE);
        brandTitle.setTextSize(20);
        brandTitle.setTypeface(Typeface.DEFAULT_BOLD);
        titleWrap.addView(brandTitle);

        TextView brandSub = new TextView(this);
        brandSub.setText("Device Account • v" + SyncEngine.AGENT_VERSION);
        brandSub.setTextColor(Color.parseColor("#94A3B8"));
        brandSub.setTextSize(11.5f);
        titleWrap.addView(brandSub);

        header.addView(titleWrap);

        statusBadge = UiKit.pillBadge(this, "Active", "#052E1E", "#059669", "#34D399");
        header.addView(statusBadge);
        root.addView(header);

        // Financing Summary Card
        LinearLayout financeCard = new LinearLayout(this);
        financeCard.setOrientation(LinearLayout.VERTICAL);
        financeCard.setBackground(UiKit.roundedCard(this, "#111827", "#1F2937", 14, 1));
        financeCard.setPadding(UiKit.dp(this, 18), UiKit.dp(this, 18), UiKit.dp(this, 18), UiKit.dp(this, 16));
        financeCardBody = new LinearLayout(this);
        financeCardBody.setOrientation(LinearLayout.VERTICAL);
        financeCard.addView(financeCardBody);
        root.addView(financeCard);

        // Primary Actions
        root.addView(UiKit.makeButton(this, "Sync Status & Balance", "#10B981", null, "#052E1E", v -> {
            HatLockSyncJobService.scheduleImmediate(this);
            startWatchdog(true);
            Toast.makeText(this, "Syncing with ido Cloud...", Toast.LENGTH_SHORT).show();
        }));

        root.addView(UiKit.makeButton(this, "Open Payment Portal", "#1E293B", "#334155", "#F8FAFC", v -> {
            try {
                String url = ConfigStore.getApiUrl(this) + "/portal/";
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception e) {
                Toast.makeText(this, "No browser available to open portal", Toast.LENGTH_SHORT).show();
            }
        }));

        root.addView(UiKit.makeButton(this, "Enter Offline Unlock Code", "#0C4A6E", "#0284C7", "#E0F2FE", v -> {
            UiKit.showOfflineVoucherDialog(this, this::refreshStatusUi);
        }));

        root.addView(UiKit.makeButton(this, "Call Support", "#0F172A", "#1F2937", "#CBD5E1", v -> {
            String phone = ConfigStore.getBusinessContact(this);
            startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone)));
        }));

        // Protection & Diagnostics Card
        LinearLayout diagCard = new LinearLayout(this);
        diagCard.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        dlp.setMargins(0, UiKit.dp(this, 18), 0, 0);
        diagCard.setLayoutParams(dlp);
        diagCard.setBackground(UiKit.roundedCard(this, "#111827", "#1F2937", 14, 1));
        diagCard.setPadding(UiKit.dp(this, 18), UiKit.dp(this, 16), UiKit.dp(this, 18), UiKit.dp(this, 16));

        TextView diagHeading = new TextView(this);
        diagHeading.setText("PROTECTION & DIAGNOSTICS");
        diagHeading.setTextColor(Color.parseColor("#64748B"));
        diagHeading.setTextSize(10.5f);
        diagHeading.setTypeface(Typeface.DEFAULT_BOLD);
        diagHeading.setLetterSpacing(0.06f);
        diagHeading.setPadding(0, 0, 0, UiKit.dp(this, 6));
        diagCard.addView(diagHeading);

        diagnosticsCardBody = new LinearLayout(this);
        diagnosticsCardBody.setOrientation(LinearLayout.VERTICAL);
        diagCard.addView(diagnosticsCardBody);
        root.addView(diagCard);

        // Manual Setup Card (Hidden once Device Owner + enrolled, or released)
        manualSetupContainer = new LinearLayout(this);
        manualSetupContainer.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        slp.setMargins(0, UiKit.dp(this, 18), 0, 0);
        manualSetupContainer.setLayoutParams(slp);
        manualSetupContainer.setBackground(UiKit.roundedCard(this, "#111827", "#1F2937", 14, 1));
        manualSetupContainer.setPadding(UiKit.dp(this, 18), UiKit.dp(this, 16), UiKit.dp(this, 18), UiKit.dp(this, 18));

        TextView setupTitle = new TextView(this);
        setupTitle.setText("MANUAL ENROLLMENT");
        setupTitle.setTextColor(Color.parseColor("#64748B"));
        setupTitle.setTextSize(10.5f);
        setupTitle.setTypeface(Typeface.DEFAULT_BOLD);
        setupTitle.setLetterSpacing(0.06f);
        manualSetupContainer.addView(setupTitle);

        manualSetupContainer.addView(UiKit.labelText(this, "Device ID (UUID)", 10));
        deviceIdInput = UiKit.makeInput(this, "Paste deviceId from ido Dashboard", ConfigStore.getDeviceId(this), InputType.TYPE_CLASS_TEXT);
        manualSetupContainer.addView(deviceIdInput);

        manualSetupContainer.addView(UiKit.labelText(this, "Server URL", 10));
        apiUrlInput = UiKit.makeInput(this, ConfigStore.DEFAULT_API_URL, ConfigStore.getApiUrl(this), InputType.TYPE_TEXT_VARIATION_URI);
        manualSetupContainer.addView(apiUrlInput);

        manualSetupContainer.addView(UiKit.makeButton(this, "Save & Enroll Device", "#1E293B", "#334155", "#FFFFFF", v -> {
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
        }));

        manualSetupContainer.addView(UiKit.makeButton(this, "Enable Device Admin", "#0F172A", "#1F2937", "#CBD5E1", v -> {
            Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
            intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, HatLockDeviceAdminReceiver.getComponentName(this));
            intent.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Required for ido device financing protection.");
            startActivity(intent);
        }));

        root.addView(manualSetupContainer);

        TextView footer = new TextView(this);
        footer.setText("Secured by ido • Luxeenet");
        footer.setTextColor(Color.parseColor("#475569"));
        footer.setTextSize(11);
        footer.setGravity(Gravity.CENTER);
        footer.setPadding(0, UiKit.dp(this, 20), 0, 0);
        root.addView(footer);

        scroll.addView(root);
        setContentView(scroll);

        requestNotificationPermissionIfNeeded();

        if (!ConfigStore.isReleased(this)) {
            HatLockSyncJobService.schedulePeriodic(this);
            startWatchdog(false);
        }
        refreshStatusUi();
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 4001);
                }
            } catch (Exception ignored) {}
        }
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
        long offlinePassMs = ConfigStore.getOfflineOverrideRemainingMs(this);
        String offlineSecret = ConfigStore.getOfflineUnlockSecret(this);
        boolean voucherReady = offlineSecret != null && offlineSecret.length() == 64;

        // Status pill
        if (released) {
            updateBadge("Owned by You", "#052E1E", "#059669", "#34D399");
        } else if (offlinePassMs > 0L) {
            updateBadge("Offline Pass", "#0C4A6E", "#0284C7", "#7DD3FC");
        } else if (locked) {
            updateBadge("Restricted", "#450A0A", "#DC2626", "#FCA5A5");
        } else {
            updateBadge("Protected", "#052E1E", "#059669", "#34D399");
        }

        // Financing Summary Card
        financeCardBody.removeAllViews();

        TextView orgLabel = new TextView(this);
        orgLabel.setText(ConfigStore.getBusinessName(this));
        orgLabel.setTextColor(Color.parseColor("#94A3B8"));
        orgLabel.setTextSize(12);
        financeCardBody.addView(orgLabel);

        TextView balLabel = new TextView(this);
        balLabel.setText("Balance Remaining");
        balLabel.setTextColor(Color.parseColor("#64748B"));
        balLabel.setTextSize(11);
        balLabel.setPadding(0, UiKit.dp(this, 8), 0, 0);
        financeCardBody.addView(balLabel);

        TextView balValue = new TextView(this);
        balValue.setText(UiKit.formatTzs(ConfigStore.getOutstandingBalanceTZS(this)));
        balValue.setTextColor(Color.WHITE);
        balValue.setTextSize(26);
        balValue.setTypeface(Typeface.DEFAULT_BOLD);
        balValue.setPadding(0, UiKit.dp(this, 2), 0, UiKit.dp(this, 6));
        financeCardBody.addView(balValue);

        if (offlinePassMs > 0L) {
            TextView passBanner = new TextView(this);
            passBanner.setText("Offline unlock active: " + UiKit.formatDurationRemaining(offlinePassMs) + " remaining");
            passBanner.setTextColor(Color.parseColor("#7DD3FC"));
            passBanner.setTextSize(12);
            passBanner.setPadding(UiKit.dp(this, 10), UiKit.dp(this, 7), UiKit.dp(this, 10), UiKit.dp(this, 7));
            passBanner.setBackground(UiKit.roundedCard(this, "#0C4A6E", "#0284C7", 8, 1));
            LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            plp.setMargins(0, UiKit.dp(this, 4), 0, UiKit.dp(this, 8));
            passBanner.setLayoutParams(plp);
            financeCardBody.addView(passBanner);
        }

        financeCardBody.addView(UiKit.divider(this));

        String nextDueDate = ConfigStore.getNextDueDateIso(this);
        String shortDate = nextDueDate.length() >= 10 ? nextDueDate.substring(0, 10) : "—";
        financeCardBody.addView(UiKit.infoRow(this, "Agreement", ConfigStore.getAgreementNumber(this), "#F8FAFC", true));
        financeCardBody.addView(UiKit.infoRow(this, "Next Instalment", UiKit.formatTzs(ConfigStore.getNextDueAmountTZS(this)), "#34D399", true));
        financeCardBody.addView(UiKit.infoRow(this, "Due Date", shortDate, "#E2E8F0", false));
        financeCardBody.addView(UiKit.infoRow(this, "Support", ConfigStore.getBusinessContact(this), "#E2E8F0", false));

        // Diagnostics Card
        diagnosticsCardBody.removeAllViews();
        String protectionMode = isOwner ? "Device Owner (Full)" : (isAdmin ? "Device Admin" : "Standard");
        diagnosticsCardBody.addView(UiKit.infoRow(
            this,
            "Protection Mode",
            protectionMode,
            isOwner ? "#34D399" : "#FBBF24",
            true
        ));
        diagnosticsCardBody.addView(UiKit.infoRow(
            this,
            "Enrolled",
            enrolled ? "Yes" : "Pending",
            enrolled ? "#34D399" : "#FBBF24",
            false
        ));
        diagnosticsCardBody.addView(UiKit.infoRow(
            this,
            "Offline Vouchers",
            voucherReady ? ("Ready • #" + ConfigStore.getLastOfflineCounter(this)) : "Pending Sync",
            voucherReady ? "#38BDF8" : "#FBBF24",
            false
        ));

        final String fullDevId = ConfigStore.getDeviceId(this);
        LinearLayout idRow = UiKit.infoRow(this, "Device ID", UiKit.shortUuid(fullDevId), "#CBD5E1", false);
        if (!fullDevId.isEmpty()) {
            idRow.setOnClickListener(v -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("ido Device ID", fullDevId));
                    Toast.makeText(this, "Device ID copied", Toast.LENGTH_SHORT).show();
                }
            });
        }
        diagnosticsCardBody.addView(idRow);
        diagnosticsCardBody.addView(UiKit.infoRow(this, "Last Sync", ConfigStore.getLastSync(this), "#CBD5E1", false));

        String lastErr = ConfigStore.getLastSyncError(this);
        if (lastErr != null && !lastErr.isEmpty()) {
            TextView errView = new TextView(this);
            errView.setText("Last sync notice: " + lastErr);
            errView.setTextColor(Color.parseColor("#FCA5A5"));
            errView.setTextSize(11.5f);
            errView.setPadding(UiKit.dp(this, 10), UiKit.dp(this, 7), UiKit.dp(this, 10), UiKit.dp(this, 7));
            errView.setBackground(UiKit.roundedCard(this, "#450A0A", "#991B1B", 8, 1));
            LinearLayout.LayoutParams elp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            elp.setMargins(0, UiKit.dp(this, 8), 0, 0);
            errView.setLayoutParams(elp);
            diagnosticsCardBody.addView(errView);
        }

        if (manualSetupContainer != null) {
            boolean hideSetup = (isOwner && enrolled) || released;
            manualSetupContainer.setVisibility(hideSetup ? View.GONE : View.VISIBLE);
        }
    }

    private void updateBadge(String text, String bgHex, String borderHex, String fgHex) {
        if (statusBadge == null) return;
        statusBadge.setText(text);
        statusBadge.setTextColor(Color.parseColor(fgHex));
        statusBadge.setBackground(UiKit.roundedCard(this, bgHex, borderHex, 999, 1));
    }
}

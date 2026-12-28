package com.luxeenet.hatlock.mdm;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class LockScreenActivity extends Activity {
    private TextView agreementRefView;
    private TextView balanceAmountView;
    private TextView nextDueView;
    private TextView messageView;
    private TextView instructionsView;
    private TextView orgContactView;

    private final BroadcastReceiver unlockReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            try {
                stopLockTask();
            } catch (Exception ignored) {}
            finish();
        }
    };

    private final BroadcastReceiver statusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            updateDisplayedInfo();
            if (!PolicyEnforcer.shouldBeLocked(LockScreenActivity.this)) {
                try {
                    stopLockTask();
                } catch (Exception ignored) {}
                finish();
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        );

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#080C14"));
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_VERTICAL);
        int padH = UiKit.dp(this, 22);
        int padV = UiKit.dp(this, 24);
        root.setPadding(padH, padV, padH, padV);

        applyEdgeToEdgeInsets(root, padH, padV);

        // Top Brand Row
        LinearLayout topBrand = new LinearLayout(this);
        topBrand.setOrientation(LinearLayout.HORIZONTAL);
        topBrand.setGravity(Gravity.CENTER);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_launcher_ido);
        LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(UiKit.dp(this, 38), UiKit.dp(this, 38));
        logoLp.setMargins(0, 0, UiKit.dp(this, 10), 0);
        logo.setLayoutParams(logoLp);
        topBrand.addView(logo);

        TextView brand = new TextView(this);
        brand.setText("ido");
        brand.setTextColor(Color.WHITE);
        brand.setTextSize(22);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        topBrand.addView(brand);
        root.addView(topBrand);

        LinearLayout badgeWrap = new LinearLayout(this);
        badgeWrap.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        blp.setMargins(0, UiKit.dp(this, 14), 0, UiKit.dp(this, 16));
        badgeWrap.setLayoutParams(blp);
        badgeWrap.addView(UiKit.pillBadge(this, "DEVICE RESTRICTED", "#450A0A", "#DC2626", "#FCA5A5"));
        root.addView(badgeWrap);

        // Amount Due Card
        LinearLayout amountCard = new LinearLayout(this);
        amountCard.setOrientation(LinearLayout.VERTICAL);
        amountCard.setBackground(UiKit.roundedCard(this, "#111827", "#1F2937", 14, 1));
        amountCard.setPadding(UiKit.dp(this, 18), UiKit.dp(this, 18), UiKit.dp(this, 18), UiKit.dp(this, 18));

        TextView dueLabel = new TextView(this);
        dueLabel.setText("OUTSTANDING BALANCE");
        dueLabel.setTextColor(Color.parseColor("#64748B"));
        dueLabel.setTextSize(10.5f);
        dueLabel.setTypeface(Typeface.DEFAULT_BOLD);
        dueLabel.setLetterSpacing(0.06f);
        dueLabel.setGravity(Gravity.CENTER);
        amountCard.addView(dueLabel);

        balanceAmountView = new TextView(this);
        balanceAmountView.setTextColor(Color.WHITE);
        balanceAmountView.setTextSize(28);
        balanceAmountView.setTypeface(Typeface.DEFAULT_BOLD);
        balanceAmountView.setGravity(Gravity.CENTER);
        balanceAmountView.setPadding(0, UiKit.dp(this, 4), 0, UiKit.dp(this, 2));
        amountCard.addView(balanceAmountView);

        nextDueView = new TextView(this);
        nextDueView.setTextColor(Color.parseColor("#34D399"));
        nextDueView.setTextSize(13);
        nextDueView.setTypeface(Typeface.DEFAULT_BOLD);
        nextDueView.setGravity(Gravity.CENTER);
        amountCard.addView(nextDueView);

        amountCard.addView(UiKit.divider(this));

        // Agreement Reference Row + Copy button
        LinearLayout refRow = new LinearLayout(this);
        refRow.setOrientation(LinearLayout.HORIZONTAL);
        refRow.setGravity(Gravity.CENTER_VERTICAL);

        agreementRefView = new TextView(this);
        agreementRefView.setTextColor(Color.parseColor("#F8FAFC"));
        agreementRefView.setTextSize(13);
        agreementRefView.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        agreementRefView.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        refRow.addView(agreementRefView);

        TextView copyRefBtn = UiKit.pillBadge(this, "Copy Ref", "#1E293B", "#334155", "#E2E8F0");
        copyRefBtn.setOnClickListener(v -> {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("ido Agreement Ref", ConfigStore.getAgreementNumber(this)));
                Toast.makeText(this, "Agreement reference copied", Toast.LENGTH_SHORT).show();
            }
        });
        refRow.addView(copyRefBtn);
        amountCard.addView(refRow);

        messageView = new TextView(this);
        messageView.setTextColor(Color.parseColor("#CBD5E1"));
        messageView.setTextSize(12.5f);
        messageView.setPadding(0, UiKit.dp(this, 10), 0, 0);
        amountCard.addView(messageView);

        root.addView(amountCard);

        // Payment Instructions Card
        LinearLayout payCard = new LinearLayout(this);
        payCard.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams pclp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        pclp.setMargins(0, UiKit.dp(this, 12), 0, UiKit.dp(this, 6));
        payCard.setLayoutParams(pclp);
        payCard.setBackground(UiKit.roundedCard(this, "#0F172A", "#1E293B", 14, 1));
        payCard.setPadding(UiKit.dp(this, 16), UiKit.dp(this, 14), UiKit.dp(this, 16), UiKit.dp(this, 14));

        TextView payHeading = new TextView(this);
        payHeading.setText("HOW TO UNLOCK");
        payHeading.setTextColor(Color.parseColor("#38BDF8"));
        payHeading.setTextSize(10.5f);
        payHeading.setTypeface(Typeface.DEFAULT_BOLD);
        payHeading.setLetterSpacing(0.06f);
        payCard.addView(payHeading);

        instructionsView = new TextView(this);
        instructionsView.setTextColor(Color.parseColor("#CBD5E1"));
        instructionsView.setTextSize(12.5f);
        instructionsView.setPadding(0, UiKit.dp(this, 6), 0, UiKit.dp(this, 6));
        payCard.addView(instructionsView);

        orgContactView = new TextView(this);
        orgContactView.setTextColor(Color.parseColor("#94A3B8"));
        orgContactView.setTextSize(11.5f);
        payCard.addView(orgContactView);
        root.addView(payCard);

        // Primary Actions
        root.addView(UiKit.makeButton(this, "Check Payment Status", "#10B981", null, "#052E1E", v -> {
            HatLockSyncJobService.scheduleImmediate(this);
            try {
                Intent svc = new Intent(this, HatLockService.class);
                svc.setAction(HatLockService.ACTION_SYNC_NOW);
                startService(svc);
            } catch (Exception ignored) {}
            Toast.makeText(this, "Checking payment status...", Toast.LENGTH_SHORT).show();
        }));

        root.addView(UiKit.makeButton(this, "Enter Offline Unlock Code", "#0C4A6E", "#0284C7", "#E0F2FE", v -> {
            UiKit.showOfflineVoucherDialog(this, () -> {
                try {
                    stopLockTask();
                } catch (Exception ignored) {}
                finish();
            });
        }));

        root.addView(UiKit.makeButton(this, "Call Support", "#1E293B", "#334155", "#F8FAFC", v -> {
            String phone = ConfigStore.getBusinessContact(this);
            startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone)));
        }));

        // Bottom 2-column Row: Emergency & Secure Internet Panel
        LinearLayout bottomRow = new LinearLayout(this);
        bottomRow.setOrientation(LinearLayout.HORIZONTAL);
        bottomRow.setGravity(Gravity.CENTER);

        Button emergencyBtn = UiKit.makeButton(this, "Emergency (112)", "#450A0A", "#991B1B", "#FECACA", v -> {
            startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:112")));
        });
        LinearLayout.LayoutParams half1 = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        half1.setMargins(0, UiKit.dp(this, 10), UiKit.dp(this, 5), 0);
        emergencyBtn.setLayoutParams(half1);
        bottomRow.addView(emergencyBtn);

        Button netBtn = UiKit.makeButton(this, "Internet / Wi-Fi", "#0F172A", "#1F2937", "#CBD5E1", v -> openConnectivityPanel());
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        half2.setMargins(UiKit.dp(this, 5), UiKit.dp(this, 10), 0, 0);
        netBtn.setLayoutParams(half2);
        bottomRow.addView(netBtn);

        root.addView(bottomRow);

        scroll.addView(root);
        setContentView(scroll);

        updateDisplayedInfo();
        enterLockTaskIfAllowed();
    }

    private void openConnectivityPanel() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startActivity(new Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY));
            } else {
                startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
            }
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
            } catch (Exception ignored) {}
        }
    }

    private void updateDisplayedInfo() {
        long balance = ConfigStore.getOutstandingBalanceTZS(this);
        long nextDue = ConfigStore.getNextDueAmountTZS(this);

        if (balanceAmountView != null) {
            balanceAmountView.setText(UiKit.formatTzs(balance));
        }
        if (nextDueView != null) {
            nextDueView.setText(nextDue > 0 ? ("Next Instalment: " + UiKit.formatTzs(nextDue)) : "Contact provider to restore access");
        }
        if (agreementRefView != null) {
            agreementRefView.setText("Ref: " + ConfigStore.getAgreementNumber(this));
        }
        if (messageView != null) {
            messageView.setText(ConfigStore.getLockMessage(this));
        }
        if (instructionsView != null) {
            instructionsView.setText(ConfigStore.getPaymentInstructions(this));
        }
        if (orgContactView != null) {
            orgContactView.setText(ConfigStore.getBusinessName(this) + " • Support: " + ConfigStore.getBusinessContact(this));
        }
    }

    private void enterLockTaskIfAllowed() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (dpm != null && dpm.isLockTaskPermitted(getPackageName())) {
            try {
                startLockTask();
            } catch (Exception ignored) {}
        }
    }

    private void applyEdgeToEdgeInsets(View root, final int padH, final int padV) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                v.setPadding(padH + bars.left, padV + bars.top, padH + bars.right, padV + bars.bottom);
                return insets;
            });
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!PolicyEnforcer.shouldBeLocked(this)) {
            try {
                stopLockTask();
            } catch (Exception ignored) {}
            finish();
            return;
        }
        updateDisplayedInfo();
        enterLockTaskIfAllowed();

        IntentFilter unlockFilter = new IntentFilter(PolicyEnforcer.ACTION_UNLOCK_BROADCAST);
        IntentFilter statusFilter = new IntentFilter(SyncEngine.ACTION_STATUS_UPDATED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(unlockReceiver, unlockFilter, Context.RECEIVER_NOT_EXPORTED);
            registerReceiver(statusReceiver, statusFilter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(unlockReceiver, unlockFilter);
            registerReceiver(statusReceiver, statusFilter);
        }
    }

    @Override
    protected void onPause() {
        try {
            unregisterReceiver(unlockReceiver);
        } catch (Exception ignored) {}
        try {
            unregisterReceiver(statusReceiver);
        } catch (Exception ignored) {}
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (!PolicyEnforcer.shouldBeLocked(this)) {
            super.onBackPressed();
        }
    }
}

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
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.NumberFormat;
import java.util.Locale;

public class LockScreenActivity extends Activity {
    private TextView messageView;
    private TextView balanceView;
    private TextView instructionsView;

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
        scroll.setBackgroundColor(Color.parseColor("#080c14"));
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(56, 64, 56, 64);

        applyEdgeToEdgeInsets(root);

        TextView badge = new TextView(this);
        badge.setText("HATLOCK PRO DEVICE SECURITY");
        badge.setTextColor(Color.parseColor("#38bdf8"));
        badge.setTextSize(12);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView title = new TextView(this);
        title.setText("DEVICE RESTRICTED");
        title.setTextColor(Color.parseColor("#f87171"));
        title.setTextSize(26);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 20, 0, 12);
        root.addView(title);

        balanceView = new TextView(this);
        balanceView.setTextColor(Color.parseColor("#34d399"));
        balanceView.setTextSize(18);
        balanceView.setTypeface(null, Typeface.BOLD);
        balanceView.setGravity(Gravity.CENTER);
        balanceView.setPadding(24, 20, 24, 20);
        balanceView.setBackgroundColor(Color.parseColor("#0f172a"));
        root.addView(balanceView);

        messageView = new TextView(this);
        messageView.setTextColor(Color.parseColor("#e2e8f0"));
        messageView.setTextSize(14);
        messageView.setGravity(Gravity.CENTER);
        messageView.setPadding(0, 20, 0, 12);
        root.addView(messageView);

        instructionsView = new TextView(this);
        instructionsView.setTextColor(Color.parseColor("#94a3b8"));
        instructionsView.setTextSize(13);
        instructionsView.setGravity(Gravity.CENTER);
        instructionsView.setPadding(0, 8, 0, 32);
        root.addView(instructionsView);

        root.addView(makeButton("Check Payment Status (Sync Now)", "#34d399", "#080c14", v -> {
            HatLockSyncJobService.scheduleImmediate(this);
            try {
                Intent svc = new Intent(this, HatLockService.class);
                svc.setAction(HatLockService.ACTION_SYNC_NOW);
                startService(svc);
            } catch (Exception ignored) {}
            Toast.makeText(this, "Checking payment status...", Toast.LENGTH_SHORT).show();
        }));

        root.addView(makeButton("Enter Offline Unlock Code", "#38bdf8", "#080c14", v -> showOfflineCodeDialog()));

        root.addView(makeButton("Call Support", "#1e293b", "#f8fafc", v -> {
            String phone = ConfigStore.getBusinessContact(this);
            Intent dial = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone));
            startActivity(dial);
        }));

        LinearLayout bottomRow = new LinearLayout(this);
        bottomRow.setOrientation(LinearLayout.HORIZONTAL);
        bottomRow.setGravity(Gravity.CENTER);

        Button emergencyBtn = makeButton("Emergency (112)", "#7f1d1d", "#fecaca", v -> {
            Intent dial = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:112"));
            startActivity(dial);
        });
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        half.setMargins(0, 12, 8, 0);
        emergencyBtn.setLayoutParams(half);
        bottomRow.addView(emergencyBtn);

        Button wifiBtn = makeButton("Wi-Fi Settings", "#1e293b", "#cbd5e1", v -> {
            try {
                startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
            } catch (Exception ignored) {}
        });
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        half2.setMargins(8, 12, 0, 0);
        wifiBtn.setLayoutParams(half2);
        bottomRow.addView(wifiBtn);

        root.addView(bottomRow);
        scroll.addView(root);
        setContentView(scroll);

        updateDisplayedInfo();
        enterLockTaskIfAllowed();
    }

    private Button makeButton(String text, String bgHex, String fgHex, View.OnClickListener listener) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setBackgroundColor(Color.parseColor(bgHex));
        btn.setTextColor(Color.parseColor(fgHex));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(0, 12, 0, 0);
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
            .setPositiveButton("Unlock", (dialog, which) -> {
                String code = input.getText().toString();
                CryptoVerifier.OfflineResult result = CryptoVerifier.verifyOfflineUnlockCode(this, code);
                Toast.makeText(this, result.message, Toast.LENGTH_LONG).show();
                if (result.valid) {
                    PolicyEnforcer.applyPolicies(this, false);
                    try {
                        stopLockTask();
                    } catch (Exception ignored) {}
                    finish();
                }
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    private void updateDisplayedInfo() {
        NumberFormat nf = NumberFormat.getIntegerInstance(Locale.US);
        long balance = ConfigStore.getOutstandingBalanceTZS(this);
        long nextDue = ConfigStore.getNextDueAmountTZS(this);

        if (balanceView != null) {
            String balText = "Agreement: " + ConfigStore.getAgreementNumber(this)
                + "\nBalance: TZS " + nf.format(balance);
            if (nextDue > 0) {
                balText += "  •  Due: TZS " + nf.format(nextDue);
            }
            balanceView.setText(balText);
        }
        if (messageView != null) {
            messageView.setText(ConfigStore.getLockMessage(this));
        }
        if (instructionsView != null) {
            instructionsView.setText(
                ConfigStore.getPaymentInstructions(this)
                    + "\n\nOrganization: " + ConfigStore.getBusinessName(this)
                    + "\nSupport: " + ConfigStore.getBusinessContact(this)
            );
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

    private void applyEdgeToEdgeInsets(View root) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                v.setPadding(56 + bars.left, 48 + bars.top, 56 + bars.right, 48 + bars.bottom);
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

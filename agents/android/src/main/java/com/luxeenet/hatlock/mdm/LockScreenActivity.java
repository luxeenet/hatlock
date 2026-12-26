package com.luxeenet.hatlock.mdm;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class LockScreenActivity extends Activity {
    private TextView messageView;

    private final BroadcastReceiver unlockReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            try {
                stopLockTask();
            } catch (Exception ignored) {}
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD |
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        );

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#080c14"));
        root.setPadding(64, 64, 64, 64);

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
        title.setPadding(0, 24, 0, 16);
        root.addView(title);

        messageView = new TextView(this);
        messageView.setText(ConfigStore.getLockMessage(this));
        messageView.setTextColor(Color.parseColor("#e2e8f0"));
        messageView.setTextSize(15);
        messageView.setGravity(Gravity.CENTER);
        messageView.setPadding(0, 12, 0, 32);
        root.addView(messageView);

        TextView info = new TextView(this);
        info.setText(
                "Organization: " + ConfigStore.getBusinessName(this) + "\n" +
                "Agreement: " + ConfigStore.getAgreementNumber(this) + "\n" +
                "Support: " + ConfigStore.getBusinessContact(this)
        );
        info.setTextColor(Color.parseColor("#94a3b8"));
        info.setTextSize(13);
        info.setGravity(Gravity.CENTER);
        info.setPadding(0, 0, 0, 40);
        root.addView(info);

        Button refreshBtn = new Button(this);
        refreshBtn.setText("Check Payment Status");
        refreshBtn.setTextColor(Color.parseColor("#080c14"));
        refreshBtn.setBackgroundColor(Color.parseColor("#34d399"));
        refreshBtn.setOnClickListener(v -> {
            Intent svc = new Intent(this, HatLockService.class);
            svc.setAction(HatLockService.ACTION_SYNC_NOW);
            startService(svc);
        });
        root.addView(refreshBtn);

        setContentView(root);

        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (dpm != null && dpm.isLockTaskPermitted(getPackageName())) {
            try {
                startLockTask();
            } catch (Exception ignored) {}
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!ConfigStore.isRestricted(this)) {
            finish();
            return;
        }
        if (messageView != null) {
            messageView.setText(ConfigStore.getLockMessage(this));
        }
        IntentFilter filter = new IntentFilter(HatLockService.ACTION_UNLOCK_BROADCAST);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(unlockReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(unlockReceiver, filter);
        }
    }

    @Override
    protected void onPause() {
        try {
            unregisterReceiver(unlockReceiver);
        } catch (Exception ignored) {}
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (!ConfigStore.isRestricted(this)) {
            super.onBackPressed();
        }
    }
}

package com.luxeenet.hatlock.mdm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.admin.DevicePolicyManager;
import android.app.admin.FactoryResetProtectionPolicy;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.UserManager;
import android.telecom.TelecomManager;
import android.util.Log;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;

public final class PolicyEnforcer {
    private static final String TAG = "HatLockPolicy";
    private static final String REMINDER_CHANNEL_ID = "hatlock_payment_reminders";
    private static final int REMINDER_NOTIFICATION_ID = 2001;
    public static final String ACTION_UNLOCK_BROADCAST = "com.luxeenet.hatlock.mdm.ACTION_UNLOCK";

    private PolicyEnforcer() {}

    public static boolean shouldBeLocked(Context ctx) {
        if (ConfigStore.isReleased(ctx)) {
            return false;
        }
        long now = ConfigStore.getEffectiveNowMs(ctx);
        if (ConfigStore.getOfflineOverrideUntilMs(ctx) > now) {
            return false;
        }
        if (ConfigStore.isRestricted(ctx)) {
            return true;
        }
        long graceUntil = ConfigStore.getGraceUntilEpochMs(ctx);
        return graceUntil > 0L && now > graceUntil;
    }

    public static void applyPolicies(Context ctx, boolean triggerLockNow) {
        DevicePolicyManager dpm = (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
        ComponentName admin = HatLockDeviceAdminReceiver.getComponentName(ctx);
        String pkg = ctx.getPackageName();
        boolean isOwner = dpm != null && dpm.isDeviceOwnerApp(pkg);

        // Full ownership release (contract paid off or permanent offline unlock code)
        if (ConfigStore.isReleased(ctx)) {
            releaseDevice(ctx, dpm, admin, pkg, isOwner);
            return;
        }

        boolean locked = shouldBeLocked(ctx);

        if (isOwner) {
            applyPermanentAntiTamper(ctx, dpm, admin, pkg);
            if (locked) {
                applyLockRestrictions(ctx, dpm, admin, pkg);
            } else {
                clearLockRestrictions(dpm, admin);
            }
        }

        if (locked) {
            launchLockScreen(ctx);
            if (triggerLockNow && dpm != null && dpm.isAdminActive(admin)) {
                try {
                    dpm.lockNow();
                } catch (Exception e) {
                    Log.w(TAG, "lockNow failed: " + e.getMessage());
                }
            }
        } else {
            Intent unlockIntent = new Intent(ACTION_UNLOCK_BROADCAST);
            unlockIntent.setPackage(pkg);
            ctx.sendBroadcast(unlockIntent);
            maybeNotifyPaymentReminder(ctx);
        }
    }

    private static void applyPermanentAntiTamper(Context ctx, DevicePolicyManager dpm, ComponentName admin, String pkg) {
        try {
            dpm.addUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_SAFE_BOOT);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_DEBUGGING_FEATURES);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_ADD_USER);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_REMOVE_USER);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_CONFIG_DATE_TIME);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES);
            dpm.setUninstallBlocked(admin, pkg, true);
            dpm.setOrganizationName(admin, ConfigStore.getBusinessName(ctx));
            dpm.setDeviceOwnerLockScreenInfo(admin, ConfigStore.getLockMessage(ctx));

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                try {
                    dpm.setPermissionGrantState(
                        admin,
                        pkg,
                        "android.permission.POST_NOTIFICATIONS",
                        DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED
                    );
                } catch (Exception ignored) {}
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                // Prevent Force Stop and Clear Data in Android 11-16 Settings
                dpm.setUserControlDisabledPackages(admin, Collections.singletonList(pkg));
                dpm.setAutoTimeEnabled(admin, true);

                // Enterprise Factory Reset Protection (EFRP)
                String frpCsv = ConfigStore.getFrpAccountIds(ctx);
                if (!frpCsv.isEmpty()) {
                    List<String> accounts = Arrays.asList(frpCsv.split(","));
                    List<String> cleaned = new ArrayList<>();
                    for (String a : accounts) {
                        if (a != null && !a.trim().isEmpty()) cleaned.add(a.trim());
                    }
                    if (!cleaned.isEmpty()) {
                        FactoryResetProtectionPolicy frp = new FactoryResetProtectionPolicy.Builder()
                            .setFactoryResetProtectionAccounts(cleaned)
                            .setFactoryResetProtectionEnabled(true)
                            .build();
                        dpm.setFactoryResetProtectionPolicy(admin, frp);
                    }
                }
            } else {
                dpm.setAutoTimeRequired(admin, true);
            }
        } catch (Exception e) {
            Log.w(TAG, "Anti-tamper policy note: " + e.getMessage());
        }
    }

    private static void applyLockRestrictions(Context ctx, DevicePolicyManager dpm, ComponentName admin, String pkg) {
        try {
            dpm.addUserRestriction(admin, UserManager.DISALLOW_USB_FILE_TRANSFER);
            dpm.addUserRestriction(admin, UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA);
            dpm.setCameraDisabled(admin, true);
            dpm.setStatusBarDisabled(admin, true);
            dpm.setKeyguardDisabledFeatures(
                admin,
                DevicePolicyManager.KEYGUARD_DISABLE_FINGERPRINT
                    | DevicePolicyManager.KEYGUARD_DISABLE_FACE
                    | DevicePolicyManager.KEYGUARD_DISABLE_UNREDACTED_NOTIFICATIONS
            );

            List<String> allowList = new ArrayList<>();
            allowList.add(pkg);
            allowList.add("com.android.phone");
            allowList.add("com.android.server.telecom");
            allowList.add("com.android.settings");

            try {
                TelecomManager telecom = (TelecomManager) ctx.getSystemService(Context.TELECOM_SERVICE);
                if (telecom != null && telecom.getDefaultDialerPackage() != null) {
                    allowList.add(telecom.getDefaultDialerPackage());
                }
            } catch (Exception ignored) {}

            dpm.setLockTaskPackages(admin, allowList.toArray(new String[0]));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE);
            }
        } catch (Exception e) {
            Log.w(TAG, "Lock restriction note: " + e.getMessage());
        }
    }

    private static void clearLockRestrictions(DevicePolicyManager dpm, ComponentName admin) {
        try {
            dpm.clearUserRestriction(admin, UserManager.DISALLOW_USB_FILE_TRANSFER);
            dpm.clearUserRestriction(admin, UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA);
            dpm.setCameraDisabled(admin, false);
            dpm.setStatusBarDisabled(admin, false);
            dpm.setKeyguardDisabledFeatures(admin, DevicePolicyManager.KEYGUARD_DISABLE_FEATURES_NONE);
        } catch (Exception e) {
            Log.w(TAG, "Clear lock restriction note: " + e.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private static void releaseDevice(Context ctx, DevicePolicyManager dpm, ComponentName admin, String pkg, boolean isOwner) {
        Log.i(TAG, "Releasing ido ownership and clearing Device Owner");

        Intent unlockIntent = new Intent(ACTION_UNLOCK_BROADCAST);
        unlockIntent.setPackage(pkg);
        ctx.sendBroadcast(unlockIntent);

        if (isOwner) {
            try {
                clearLockRestrictions(dpm, admin);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_SAFE_BOOT);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_DEBUGGING_FEATURES);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_ADD_USER);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_REMOVE_USER);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_CONFIG_DATE_TIME);
                dpm.clearUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES);
                dpm.setUninstallBlocked(admin, pkg, false);
                dpm.setDeviceOwnerLockScreenInfo(admin, null);
                dpm.setLockTaskPackages(admin, new String[0]);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                try {
                    dpm.setPermissionGrantState(
                        admin,
                        pkg,
                        "android.permission.POST_NOTIFICATIONS",
                        DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED
                    );
                } catch (Exception ignored) {}
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    dpm.setUserControlDisabledPackages(admin, Collections.emptyList());
                    dpm.setFactoryResetProtectionPolicy(admin, null);
                }

                HatLockSyncJobService.cancel(ctx);
                ctx.stopService(new Intent(ctx, HatLockService.class));
                dpm.clearDeviceOwnerApp(pkg);
            } catch (Exception e) {
                Log.e(TAG, "Error during ownership release: " + e.getMessage());
            }
        }
    }

    private static void launchLockScreen(Context ctx) {
        try {
            Intent lockIntent = new Intent(ctx, LockScreenActivity.class);
            lockIntent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
            );
            ctx.startActivity(lockIntent);
        } catch (Exception e) {
            Log.w(TAG, "Could not launch LockScreenActivity: " + e.getMessage());
        }
    }

    private static void maybeNotifyPaymentReminder(Context ctx) {
        long paidUntil = ConfigStore.getPaidUntilEpochMs(ctx);
        long graceUntil = ConfigStore.getGraceUntilEpochMs(ctx);
        if (paidUntil <= 0L) return;

        long now = ConfigStore.getEffectiveNowMs(ctx);
        int today = Calendar.getInstance().get(Calendar.DAY_OF_YEAR);
        if (ConfigStore.getLastNotifDay(ctx) == today) return;

        String title = null;
        String text = null;
        long nextDue = ConfigStore.getNextDueAmountTZS(ctx);

        if (now > paidUntil && graceUntil > now) {
            long hoursLeft = Math.max(1L, (graceUntil - now) / 3_600_000L);
            title = "Payment Overdue — Grace Period Active";
            text = "Pay TZS " + nextDue + " within " + hoursLeft + "h to prevent automatic device lock.";
        } else if (paidUntil > now && (paidUntil - now) <= 3L * 86_400_000L) {
            long daysLeft = Math.max(1L, (paidUntil - now + 43_200_000L) / 86_400_000L);
            title = "Upcoming Payment Reminder";
            text = "Next instalment of TZS " + nextDue + " is due in " + daysLeft + " day(s).";
        }

        if (title == null) return;

        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                    REMINDER_CHANNEL_ID,
                    "Payment Reminders",
                    NotificationManager.IMPORTANCE_HIGH
                );
                nm.createNotificationChannel(ch);
            }

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(ctx, REMINDER_CHANNEL_ID)
                : new Notification.Builder(ctx);

            nm.notify(
                REMINDER_NOTIFICATION_ID,
                b.setContentTitle(title)
                    .setContentText(text)
                    .setSmallIcon(R.drawable.ic_stat_ido)
                    .setAutoCancel(true)
                    .build()
            );
            ConfigStore.setLastNotifDay(ctx, today);
        } catch (Exception ignored) {}
    }
}

package com.luxeenet.hatlock.mdm;

import android.content.Context;
import android.os.Build;
import android.provider.Settings;
import android.telephony.TelephonyManager;

import java.io.File;

public final class TamperDetector {
    private static final String[] SU_PATHS = {
        "/system/app/Superuser.apk",
        "/sbin/su",
        "/system/bin/su",
        "/system/xbin/su",
        "/data/local/xbin/su",
        "/data/local/bin/su",
        "/system/sd/xbin/su",
        "/system/bin/failsafe/su",
        "/data/local/su",
        "/su/bin/su",
        "/data/adb/magisk"
    };

    public static final class Report {
        public final boolean rootDetected;
        public final boolean adbEnabled;
        public final boolean clockTampered;
        public final boolean simChanged;
        public final String simOperator;
        public final boolean anyTamper;
        public final String reason;

        public Report(boolean rootDetected, boolean adbEnabled, boolean clockTampered, boolean simChanged, String simOperator) {
            this.rootDetected = rootDetected;
            this.adbEnabled = adbEnabled;
            this.clockTampered = clockTampered;
            this.simChanged = simChanged;
            this.simOperator = simOperator;

            StringBuilder sb = new StringBuilder();
            if (rootDetected) append(sb, "ROOT_DETECTED");
            if (adbEnabled) append(sb, "ADB_ENABLED");
            if (clockTampered) append(sb, "CLOCK_ROLLBACK");
            if (simChanged) append(sb, "SIM_OPERATOR_CHANGED");
            this.reason = sb.toString();
            this.anyTamper = sb.length() > 0;
        }

        private static void append(StringBuilder sb, String item) {
            if (sb.length() > 0) sb.append(", ");
            sb.append(item);
        }
    }

    private TamperDetector() {}

    public static Report inspect(Context ctx) {
        boolean root = isRooted();
        boolean adb = isAdbEnabled(ctx);
        boolean clock = ConfigStore.isClockTampered(ctx);
        String simOp = getSimOperator(ctx);
        boolean simChanged = false;

        if (!simOp.isEmpty()) {
            String prev = ConfigStore.getLastSimOperator(ctx);
            if (!prev.isEmpty() && !prev.equals(simOp)) {
                simChanged = true;
            }
            ConfigStore.setLastSimOperator(ctx, simOp);
        }

        return new Report(root, adb, clock, simChanged, simOp);
    }

    public static boolean isRooted() {
        String tags = Build.TAGS;
        if (tags != null && tags.contains("test-keys")) {
            return true;
        }
        for (String path : SU_PATHS) {
            try {
                if (new File(path).exists()) {
                    return true;
                }
            } catch (Exception ignored) {}
        }
        return false;
    }

    public static boolean isAdbEnabled(Context ctx) {
        try {
            return Settings.Global.getInt(ctx.getContentResolver(), Settings.Global.ADB_ENABLED, 0) == 1;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static String getSimOperator(Context ctx) {
        try {
            TelephonyManager tm = (TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);
            if (tm != null) {
                String op = tm.getSimOperator();
                return op != null ? op.trim() : "";
            }
        } catch (Exception ignored) {}
        return "";
    }
}

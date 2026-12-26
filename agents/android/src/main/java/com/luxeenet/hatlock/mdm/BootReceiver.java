package com.luxeenet.hatlock.mdm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "HatLockBoot";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : "";
        if (Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_DATE_CHANGED.equals(action)) {

            Log.i(TAG, "Handling system event: " + action);

            // Re-enforce lock state immediately (Direct Boot safe — no FGS start from BOOT_COMPLETED on Android 15/16!)
            PolicyEnforcer.applyPolicies(context, false);

            // Schedule persistent JobScheduler sync (compliant with Android 14 / 15 / 16)
            if (!ConfigStore.isReleased(context)) {
                HatLockSyncJobService.schedulePeriodic(context);
                HatLockSyncJobService.scheduleImmediate(context);
            }
        }
    }
}

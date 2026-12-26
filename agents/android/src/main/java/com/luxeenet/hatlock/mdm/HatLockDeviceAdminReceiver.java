package com.luxeenet.hatlock.mdm;

import android.app.admin.DeviceAdminReceiver;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PersistableBundle;
import android.os.UserManager;
import android.util.Log;

public class HatLockDeviceAdminReceiver extends DeviceAdminReceiver {
    private static final String TAG = "HatLockDPC";

    public static ComponentName getComponentName(Context context) {
        return new ComponentName(context.getApplicationContext(), HatLockDeviceAdminReceiver.class);
    }

    @Override
    public void onEnabled(Context context, Intent intent) {
        super.onEnabled(context, intent);
        Log.i(TAG, "HatLock Device Admin enabled");
        startWatchdogService(context);
    }

    @Override
    public void onProfileProvisioningComplete(Context context, Intent intent) {
        super.onProfileProvisioningComplete(context, intent);
        Log.i(TAG, "Android Enterprise Device Owner provisioning complete");

        PersistableBundle extras = intent.getParcelableExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE
        );

        if (extras != null) {
            String apiUrl = extras.getString("apiUrl");
            String deviceId = extras.getString("deviceId");
            String businessName = extras.getString("businessName");
            String businessContact = extras.getString("businessContact");
            String agreementNumber = extras.getString("agreementNumber");

            if (apiUrl != null) ConfigStore.setApiUrl(context, apiUrl);
            if (deviceId != null) ConfigStore.setDeviceId(context, deviceId);
            if (businessName != null) ConfigStore.setBusinessName(context, businessName);
            if (businessContact != null) ConfigStore.setBusinessContact(context, businessContact);
            if (agreementNumber != null) ConfigStore.setAgreementNumber(context, agreementNumber);
        }

        DevicePolicyManager dpm = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        ComponentName admin = getComponentName(context);

        if (dpm != null && dpm.isDeviceOwnerApp(context.getPackageName())) {
            try {
                dpm.addUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET);
                dpm.addUserRestriction(admin, UserManager.DISALLOW_SAFE_BOOT);
                dpm.addUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES);
                dpm.setLockTaskPackages(admin, new String[]{context.getPackageName()});
                dpm.setOrganizationName(admin, ConfigStore.getBusinessName(context));
                dpm.setDeviceOwnerLockScreenInfo(admin, "Protected by " + ConfigStore.getBusinessName(context));
            } catch (Exception e) {
                Log.w(TAG, "Could not apply all Device Owner restrictions: " + e.getMessage());
            }
        }

        startWatchdogService(context);

        Intent launch = new Intent(context, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(launch);
    }

    @Override
    public CharSequence onDisableRequested(Context context, Intent intent) {
        return "Disabling HatLock Enterprise will report a tamper alert to your financing provider.";
    }

    private void startWatchdogService(Context context) {
        Intent svc = new Intent(context, HatLockService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(svc);
        } else {
            context.startService(svc);
        }
    }
}

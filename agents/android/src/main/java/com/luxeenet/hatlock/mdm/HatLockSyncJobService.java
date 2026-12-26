package com.luxeenet.hatlock.mdm;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.util.Log;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class HatLockSyncJobService extends JobService {
    private static final String TAG = "HatLockJob";
    private static final int PERIODIC_JOB_ID = 7001;
    private static final int IMMEDIATE_JOB_ID = 7002;
    private static final long PERIODIC_INTERVAL_MS = 15L * 60L * 1000L; // Android minimum JobScheduler period

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    public static void schedulePeriodic(Context ctx) {
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(ctx, HatLockSyncJobService.class);
            JobInfo info = new JobInfo.Builder(PERIODIC_JOB_ID, cn)
                .setPeriodic(PERIODIC_INTERVAL_MS)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build();
            js.schedule(info);
        } catch (Exception e) {
            Log.w(TAG, "schedulePeriodic failed: " + e.getMessage());
        }
    }

    public static void scheduleImmediate(Context ctx) {
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(ctx, HatLockSyncJobService.class);
            JobInfo info = new JobInfo.Builder(IMMEDIATE_JOB_ID, cn)
                .setMinimumLatency(500L)
                .setOverrideDeadline(10_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build();
            js.schedule(info);
        } catch (Exception e) {
            Log.w(TAG, "scheduleImmediate failed: " + e.getMessage());
        }
    }

    public static void cancel(Context ctx) {
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js != null) {
                js.cancel(PERIODIC_JOB_ID);
                js.cancel(IMMEDIATE_JOB_ID);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        executor.execute(() -> {
            try {
                SyncEngine.runSyncCycle(getApplicationContext());
            } finally {
                jobFinished(params, false);
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    @Override
    public void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }
}

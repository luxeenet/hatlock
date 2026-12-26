package com.luxeenet.hatlock.mdm;

import android.content.Context;
import android.util.Base64;
import android.util.Log;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

public final class CryptoVerifier {
    private static final String TAG = "HatLockCrypto";
    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final long LOCKOUT_DURATION_MS = 5 * 60 * 1000L;

    public static final class OfflineResult {
        public final boolean valid;
        public final String message;
        public final boolean permanent;
        public final int hours;

        public OfflineResult(boolean valid, String message, boolean permanent, int hours) {
            this.valid = valid;
            this.message = message;
            this.permanent = permanent;
            this.hours = hours;
        }
    }

    private CryptoVerifier() {}

    public static boolean verifyPolicySignature(String policyJson, String signatureBase64, String spkiBase64) {
        try {
            if (policyJson == null || signatureBase64 == null || spkiBase64 == null) {
                return false;
            }
            if (policyJson.isEmpty() || signatureBase64.isEmpty() || spkiBase64.isEmpty()) {
                return false;
            }

            String cleanSpki = spkiBase64
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s+", "");

            byte[] keyBytes = Base64.decode(cleanSpki, Base64.DEFAULT);
            byte[] sigBytes = Base64.decode(signatureBase64.trim(), Base64.DEFAULT);

            KeyFactory kf = KeyFactory.getInstance("EC");
            PublicKey pubKey = kf.generatePublic(new X509EncodedKeySpec(keyBytes));

            Signature verifier = Signature.getInstance("SHA256withECDSA");
            verifier.initVerify(pubKey);
            verifier.update(policyJson.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(sigBytes);
        } catch (Exception e) {
            Log.e(TAG, "Policy signature verification failed: " + e.getMessage());
            return false;
        }
    }

    public static OfflineResult verifyOfflineUnlockCode(Context ctx, String rawCode) {
        long now = ConfigStore.getEffectiveNowMs(ctx);
        long lockoutUntil = ConfigStore.getOfflineLockoutUntilMs(ctx);
        if (lockoutUntil > now) {
            long secsLeft = Math.max(1L, (lockoutUntil - now) / 1000L);
            return new OfflineResult(false, "Too many wrong attempts. Try again in " + secsLeft + " seconds.", false, 0);
        }

        String secretHex = ConfigStore.getOfflineUnlockSecret(ctx);
        String deviceId = ConfigStore.getDeviceId(ctx);
        if (secretHex == null || secretHex.length() != 64 || deviceId == null || deviceId.isEmpty()) {
            return new OfflineResult(false, "Offline unlock secret not provisioned yet. Connect once to internet to sync.", false, 0);
        }

        String digits = rawCode == null ? "" : rawCode.replaceAll("[\\s-]+", "");
        if (!digits.matches("\\d{12}")) {
            return new OfflineResult(false, "Enter the full 12-digit unlock code.", false, 0);
        }

        int durationDigit = Integer.parseInt(digits.substring(0, 1));
        int counter = Integer.parseInt(digits.substring(1, 3));
        String submittedCheck = digits.substring(3, 12);

        int hours = durationHoursForDigit(durationDigit);
        if (hours < 0) {
            return recordFailure(ctx, now, "Invalid duration code.");
        }

        if (counter < 1 || counter > 99) {
            return recordFailure(ctx, now, "Invalid voucher counter.");
        }

        if (counter <= ConfigStore.getLastOfflineCounter(ctx)) {
            return new OfflineResult(false, "This unlock code has already been used.", false, 0);
        }

        try {
            byte[] keyBytes = hexToBytes(secretHex);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(keyBytes, "HmacSHA256"));
            byte[] digest = mac.doFinal((deviceId + ":" + durationDigit + ":" + counter).getBytes(StandardCharsets.UTF_8));

            // Exact 31-bit big-endian positive integer matching Node.js offline-unlock.ts
            int val = ((digest[0] & 0x7F) << 24)
                    | ((digest[1] & 0xFF) << 16)
                    | ((digest[2] & 0xFF) << 8)
                    | (digest[3] & 0xFF);
            String expectedCheck = String.format(java.util.Locale.US, "%09d", val % 1_000_000_000);

            boolean match = MessageDigest.isEqual(
                submittedCheck.getBytes(StandardCharsets.UTF_8),
                expectedCheck.getBytes(StandardCharsets.UTF_8)
            );

            if (!match) {
                return recordFailure(ctx, now, "Invalid unlock code.");
            }

            ConfigStore.setLastOfflineCounter(ctx, counter);
            ConfigStore.setFailedOfflineAttempts(ctx, 0);
            ConfigStore.setOfflineLockoutUntilMs(ctx, 0L);
            ConfigStore.setRestricted(ctx, false);

            if (durationDigit == 9) {
                ConfigStore.setReleased(ctx, true);
                return new OfflineResult(true, "Permanent unlock accepted! Device ownership released.", true, 0);
            }

            long overrideUntil = now + (hours * 3_600_000L);
            ConfigStore.setOfflineOverrideUntilMs(ctx, overrideUntil);
            return new OfflineResult(true, "Device unlocked offline for " + hours + " hours.", false, hours);
        } catch (Exception e) {
            Log.e(TAG, "Offline unlock verification error: " + e.getMessage());
            return new OfflineResult(false, "Unable to verify code.", false, 0);
        }
    }

    private static OfflineResult recordFailure(Context ctx, long now, String baseMessage) {
        int attempts = ConfigStore.getFailedOfflineAttempts(ctx) + 1;
        if (attempts >= MAX_FAILED_ATTEMPTS) {
            ConfigStore.setFailedOfflineAttempts(ctx, 0);
            ConfigStore.setOfflineLockoutUntilMs(ctx, now + LOCKOUT_DURATION_MS);
            return new OfflineResult(false, "Too many failed attempts. Locked for 5 minutes.", false, 0);
        }
        ConfigStore.setFailedOfflineAttempts(ctx, attempts);
        int left = MAX_FAILED_ATTEMPTS - attempts;
        return new OfflineResult(false, baseMessage + " (" + left + " attempt(s) left)", false, 0);
    }

    private static int durationHoursForDigit(int digit) {
        switch (digit) {
            case 1: return 24;
            case 2: return 72;
            case 3: return 168;
            case 4: return 720;
            case 9: return 0;
            default: return -1;
        }
    }

    private static byte[] hexToBytes(String hex) {
        int len = hex.length();
        byte[] out = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            out[i / 2] = (byte) ((Character.digit(hex.charAt(i), 16) << 4)
                    + Character.digit(hex.charAt(i + 1), 16));
        }
        return out;
    }
}

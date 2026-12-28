package com.luxeenet.hatlock.mdm;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

public final class UiKit {
    private UiKit() {}

    public static int dp(Context ctx, int dp) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            dp,
            ctx.getResources().getDisplayMetrics()
        ));
    }

    public static GradientDrawable roundedCard(Context ctx, String bgHex, String borderHex, int radiusDp, int borderDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setShape(GradientDrawable.RECTANGLE);
        gd.setColor(Color.parseColor(bgHex));
        gd.setCornerRadius(dp(ctx, radiusDp));
        if (borderHex != null && borderDp > 0) {
            gd.setStroke(dp(ctx, borderDp), Color.parseColor(borderHex));
        }
        return gd;
    }

    public static TextView pillBadge(Context ctx, String text, String bgHex, String borderHex, String fgHex) {
        TextView tv = new TextView(ctx);
        tv.setText(text);
        tv.setTextColor(Color.parseColor(fgHex));
        tv.setTextSize(11);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setPadding(dp(ctx, 10), dp(ctx, 4), dp(ctx, 10), dp(ctx, 4));
        tv.setBackground(roundedCard(ctx, bgHex, borderHex, 999, 1));
        tv.setGravity(Gravity.CENTER);
        return tv;
    }

    public static Button makeButton(
        Context ctx,
        String text,
        String bgHex,
        String borderHex,
        String fgHex,
        View.OnClickListener listener
    ) {
        Button btn = new Button(ctx);
        btn.setText(text);
        btn.setAllCaps(false);
        btn.setTextColor(Color.parseColor(fgHex));
        btn.setTextSize(14);
        btn.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        btn.setBackground(roundedCard(ctx, bgHex, borderHex, 10, borderHex != null ? 1 : 0));
        btn.setMinHeight(dp(ctx, 46));
        btn.setPadding(dp(ctx, 16), dp(ctx, 12), dp(ctx, 16), dp(ctx, 12));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(0, dp(ctx, 10), 0, 0);
        btn.setLayoutParams(lp);
        btn.setOnClickListener(listener);
        return btn;
    }

    public static EditText makeInput(Context ctx, String hint, String initialText, int inputType) {
        EditText et = new EditText(ctx);
        et.setHint(hint);
        if (initialText != null) et.setText(initialText);
        et.setTextColor(Color.parseColor("#F9FAFB"));
        et.setHintTextColor(Color.parseColor("#6B7280"));
        et.setTextSize(13.5f);
        et.setInputType(inputType);
        et.setSingleLine(true);
        et.setPadding(dp(ctx, 14), dp(ctx, 12), dp(ctx, 14), dp(ctx, 12));
        et.setBackground(roundedCard(ctx, "#0B1120", "#334155", 9, 1));
        return et;
    }

    public static TextView labelText(Context ctx, String text, int topMarginDp) {
        TextView tv = new TextView(ctx);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#94A3B8"));
        tv.setTextSize(11.5f);
        tv.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(0, dp(ctx, topMarginDp), 0, dp(ctx, 5));
        tv.setLayoutParams(lp);
        return tv;
    }

    public static LinearLayout infoRow(Context ctx, String label, String value, String valueColorHex, boolean boldValue) {
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        rlp.setMargins(0, dp(ctx, 5), 0, dp(ctx, 5));
        row.setLayoutParams(rlp);

        TextView k = new TextView(ctx);
        k.setText(label);
        k.setTextColor(Color.parseColor("#94A3B8"));
        k.setTextSize(12.5f);
        k.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView v = new TextView(ctx);
        v.setText(value);
        v.setTextColor(Color.parseColor(valueColorHex));
        v.setTextSize(12.5f);
        v.setGravity(Gravity.END);
        if (boldValue) v.setTypeface(Typeface.DEFAULT_BOLD);

        row.addView(k);
        row.addView(v);
        return row;
    }

    public static View divider(Context ctx) {
        View d = new View(ctx);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(ctx, 1)
        );
        lp.setMargins(0, dp(ctx, 8), 0, dp(ctx, 8));
        d.setLayoutParams(lp);
        d.setBackgroundColor(Color.parseColor("#1F2937"));
        return d;
    }

    public static void attachVoucherFormatter(EditText input) {
        input.setFilters(new InputFilter[] { new InputFilter.LengthFilter(14) });
        input.addTextChangedListener(new TextWatcher() {
            private boolean editing = false;

            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                if (editing) return;
                editing = true;
                String digits = s.toString().replaceAll("\\D", "");
                if (digits.length() > 12) digits = digits.substring(0, 12);
                StringBuilder formatted = new StringBuilder();
                for (int i = 0; i < digits.length(); i++) {
                    if (i == 4 || i == 8) formatted.append('-');
                    formatted.append(digits.charAt(i));
                }
                s.replace(0, s.length(), formatted.toString());
                editing = false;
            }
        });
    }

    public static String formatDurationRemaining(long ms) {
        if (ms <= 0L) return "Expired";
        long totalMinutes = Math.max(1L, ms / 60_000L);
        long days = totalMinutes / (24L * 60L);
        long hours = (totalMinutes % (24L * 60L)) / 60L;
        long mins = totalMinutes % 60L;
        if (days > 0) return days + "d " + hours + "h";
        if (hours > 0) return hours + "h " + mins + "m";
        return mins + "m";
    }

    public static void showOfflineVoucherDialog(final Activity activity, final Runnable onSuccess) {
        String secret = ConfigStore.getOfflineUnlockSecret(activity);
        boolean ready = secret != null && secret.length() == 64;
        int lastCounter = ConfigStore.getLastOfflineCounter(activity);
        long remainingMs = ConfigStore.getOfflineOverrideRemainingMs(activity);

        LinearLayout body = new LinearLayout(activity);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(activity, 20), dp(activity, 12), dp(activity, 20), dp(activity, 4));

        TextView meta = new TextView(activity);
        StringBuilder info = new StringBuilder();
        info.append("Enter the 12-digit unlock voucher from ").append(ConfigStore.getBusinessName(activity)).append(".");
        if (!ready) {
            info.append("\n\nStatus: Offline secret not synced yet. Connect to internet once to enable offline vouchers.");
        } else {
            info.append("\n\nVoucher Engine: Ready (last used #").append(lastCounter).append(")");
            if (remainingMs > 0L) {
                info.append("\nActive Offline Pass: ").append(formatDurationRemaining(remainingMs)).append(" remaining");
            }
        }
        meta.setText(info.toString());
        meta.setTextColor(Color.parseColor("#475569"));
        meta.setTextSize(13);
        body.addView(meta);

        final EditText input = new EditText(activity);
        input.setHint("0000-0000-0000");
        input.setInputType(InputType.TYPE_CLASS_PHONE);
        input.setGravity(Gravity.CENTER);
        input.setTextSize(19);
        input.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        input.setLetterSpacing(0.08f);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        ilp.setMargins(0, dp(activity, 14), 0, dp(activity, 4));
        input.setLayoutParams(ilp);
        attachVoucherFormatter(input);
        body.addView(input);

        TextView hint = new TextView(activity);
        hint.setText("Single-use code • 24h, 3d, 7d, 30d, or Permanent release");
        hint.setTextColor(Color.parseColor("#64748B"));
        hint.setTextSize(11);
        hint.setGravity(Gravity.CENTER);
        body.addView(hint);

        new AlertDialog.Builder(activity)
            .setTitle("Offline Unlock Code")
            .setView(body)
            .setPositiveButton("Apply Code", (dialog, which) -> {
                String code = input.getText().toString();
                CryptoVerifier.OfflineResult result = CryptoVerifier.verifyOfflineUnlockCode(activity, code);
                Toast.makeText(activity, result.message, Toast.LENGTH_LONG).show();
                if (result.valid) {
                    PolicyEnforcer.applyPolicies(activity, false);
                    if (onSuccess != null) onSuccess.run();
                }
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    public static String shortUuid(String id) {
        if (id == null || id.isEmpty()) return "Not Configured";
        if (id.length() <= 14) return id;
        return id.substring(0, 8) + "…" + id.substring(id.length() - 4);
    }

    public static String formatTzs(long amount) {
        return "TZS " + String.format(Locale.US, "%,d", Math.max(0L, amount));
    }
}

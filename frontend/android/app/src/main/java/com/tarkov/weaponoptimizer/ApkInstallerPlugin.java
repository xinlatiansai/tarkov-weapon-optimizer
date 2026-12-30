package com.tarkov.weaponoptimizer;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        Context context = getContext();
        boolean granted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            context.getPackageManager().canRequestPackageInstalls();
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String rawPath = call.getString("filePath");
        if (rawPath == null || rawPath.trim().isEmpty()) {
            call.reject("filePath is required");
            return;
        }

        String normalizedPath = rawPath.trim();
        if (normalizedPath.startsWith("file://")) {
            Uri parsed = Uri.parse(normalizedPath);
            normalizedPath = parsed.getPath();
            if (normalizedPath == null || normalizedPath.trim().isEmpty()) {
                call.reject("Invalid file URI: " + rawPath);
                return;
            }
        }

        File apkFile = new File(normalizedPath);
        if (!apkFile.exists() || !apkFile.isFile()) {
            call.reject("APK file not found at path: " + normalizedPath);
            return;
        }

        Context context = getContext();
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.getPackageManager().canRequestPackageInstalls()
        ) {
            try {
                Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
                );
                settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(settingsIntent);

                JSObject result = new JSObject();
                result.put("status", "permission_required");
                call.resolve(result);
            } catch (Exception ex) {
                call.reject("Failed to open unknown app sources settings: " + ex.getMessage(), ex);
            }
            return;
        }

        try {
            Uri apkUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(installIntent);

            JSObject result = new JSObject();
            result.put("status", "launched");
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Failed to launch APK installer: " + ex.getMessage(), ex);
        }
    }
}

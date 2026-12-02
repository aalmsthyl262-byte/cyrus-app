package com.cyrus.app.device;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.provider.AlarmClock;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

/**
 * Device actions the web layer cannot do: torch, the system alarm clock and
 * launching installed apps by name. Exposed to JS as `CyrusDevice`.
 */
@CapacitorPlugin(name = "CyrusDevice")
public class CyrusDevicePlugin extends Plugin {

    private String torchCameraId() {
        CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
        if (manager == null) return null;
        try {
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics chars = manager.getCameraCharacteristics(id);
                Boolean flash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                Integer lens = chars.get(CameraCharacteristics.LENS_FACING);
                if (flash != null && flash && lens != null && lens == CameraCharacteristics.LENS_FACING_BACK) {
                    return id;
                }
            }
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics chars = manager.getCameraCharacteristics(id);
                Boolean flash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                if (flash != null && flash) return id;
            }
        } catch (CameraAccessException ignored) {
            return null;
        }
        return null;
    }

    @PluginMethod
    public void hasTorch(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", torchCameraId() != null);
        call.resolve(ret);
    }

    @PluginMethod
    public void setTorch(PluginCall call) {
        String cameraId = torchCameraId();
        if (cameraId == null) {
            call.reject("No flashlight on this device");
            return;
        }
        boolean on = call.getBoolean("on", true);
        try {
            CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
            manager.setTorchMode(cameraId, on);
            JSObject ret = new JSObject();
            ret.put("on", on);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getLocalizedMessage());
        }
    }

    @PluginMethod
    public void setAlarm(PluginCall call) {
        int hour = call.getInt("hour", 7);
        int minute = call.getInt("minute", 0);
        String label = call.getString("label", "CYRUS");
        try {
            Intent intent = new Intent(AlarmClock.ACTION_SET_ALARM);
            intent.putExtra(AlarmClock.EXTRA_HOUR, Math.max(0, Math.min(23, hour)));
            intent.putExtra(AlarmClock.EXTRA_MINUTES, Math.max(0, Math.min(59, minute)));
            intent.putExtra(AlarmClock.EXTRA_MESSAGE, label == null ? "CYRUS" : label);
            intent.putExtra(AlarmClock.EXTRA_SKIP_UI, false);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getLocalizedMessage());
        }
    }

    private static String normalize(String value) {
        if (value == null) return "";
        String n = Normalizer.normalize(value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N} ]", " ")
                .trim();
        // Light Arabic folding so "واتساب" matches "WhatsApp"-style queries less
        // often but Arabic-labelled apps match spoken Arabic names.
        return n.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
                .replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي");
    }

    private JSArray appList() {
        PackageManager pm = getContext().getPackageManager();
        Intent query = new Intent(Intent.ACTION_MAIN, null);
        query.addCategory(Intent.CATEGORY_LAUNCHER);
        List<android.content.pm.ResolveInfo> resolved = pm.queryIntentActivities(query, 0);
        JSArray apps = new JSArray();
        for (android.content.pm.ResolveInfo info : resolved) {
            try {
                ApplicationInfo appInfo = info.activityInfo.applicationInfo;
                JSObject obj = new JSObject();
                obj.put("label", String.valueOf(info.loadLabel(pm)));
                obj.put("package", appInfo.packageName);
                apps.put(obj);
            } catch (Exception ignored) {
                // skip broken entries
            }
        }
        return apps;
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("apps", appList());
        call.resolve(ret);
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        String pkg = call.getString("package");
        String name = call.getString("name", "");
        String foundLabel = null;

        if (pkg == null || pkg.isEmpty()) {
            String wanted = normalize(name);
            JSArray apps = appList();
            try {
                for (int i = 0; i < apps.length(); i++) {
                    org.json.JSONObject app = apps.getJSONObject(i);
                    String label = app.getString("label");
                    String normalized = normalize(label);
                    if (!wanted.isEmpty() && (normalized.equals(wanted) || normalized.contains(wanted) || wanted.contains(normalized))) {
                        pkg = app.getString("package");
                        foundLabel = label;
                        break;
                    }
                }
            } catch (Exception ignored) {
                // fall through to not-found
            }
        }

        JSObject ret = new JSObject();
        if (pkg == null || pkg.isEmpty()) {
            ret.put("opened", false);
            call.resolve(ret);
            return;
        }
        Intent launch = pm.getLaunchIntentForPackage(pkg);
        if (launch == null) {
            ret.put("opened", false);
            call.resolve(ret);
            return;
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(launch);
        ret.put("opened", true);
        ret.put("package", pkg);
        if (foundLabel != null) ret.put("label", foundLabel);
        call.resolve(ret);
    }
}

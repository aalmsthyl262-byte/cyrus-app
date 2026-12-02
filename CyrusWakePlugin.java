package com.cyrus.app.wake;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CyrusWake")
public class CyrusWakePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("لازم إذن الميكروفون أولًا");
            return;
        }
        Intent service = new Intent(getContext(), WakeWordService.class);
        ContextCompat.startForegroundService(getContext(), service);
        JSObject ret = new JSObject(); ret.put("started", true); call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), WakeWordService.class));
        JSObject ret = new JSObject(); ret.put("stopped", true); call.resolve(ret);
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        JSObject ret = new JSObject(); ret.put("running", WakeWordService.running); call.resolve(ret);
    }

    @PluginMethod
    public void consumeWakeEvent(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("woken", WakeWordService.woken);
        if (WakeWordService.woken) ret.put("keyword", WakeWordService.lastKeyword);
        WakeWordService.woken = false;
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        boolean granted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        if (!granted) {
            ActivityCompat.requestPermissions(getActivity(), new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}, 7301);
        }
        JSObject ret = new JSObject(); ret.put("microphone", granted); call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(getContext());
        if (!granted) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject(); ret.put("granted", granted); call.resolve(ret);
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        boolean exempt = pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        if (!exempt) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject(); ret.put("exempt", exempt); call.resolve(ret);
    }
}

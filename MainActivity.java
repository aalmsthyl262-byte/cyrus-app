package com.cyrus.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.cyrus.app.device.CyrusDevicePlugin;
import com.cyrus.app.wake.CyrusWakePlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CyrusDevicePlugin.class);
        registerPlugin(CyrusWakePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}

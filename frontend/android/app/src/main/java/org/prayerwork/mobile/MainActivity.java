package org.prayerwork.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TextToSpeechPlugin.class);
        registerPlugin(PrayerWidgetPlugin.class);
        registerPlugin(AdhanSchedulerPlugin.class);
        registerPlugin(ClockAnnouncementSchedulerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

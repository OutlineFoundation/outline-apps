package com.chuanbei.outlinemanager;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Evaluates to whether the page handled the back button.
    private static final String SEND_BACK_BUTTON_EVENT =
        "!document.dispatchEvent(new Event('backbutton', {cancelable: true}))";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript(SEND_BACK_BUTTON_EVENT, handled -> {
                    if (!"true".equals(handled)) {
                        moveTaskToBack(true);
                    }
                });
            }
        });
    }
}

package com.seewhatsinhere.app;

import android.content.Intent;
import android.nfc.NfcAdapter;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        asLink(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        asLink(intent);
        super.onNewIntent(intent);
    }

    /**
     * Tapping a sticker arrives as "NFC tag found" with the sticker's link as its data. Capacitor only
     * passes on ordinary link opens, so treat it as one and the app goes to that place
     * (components/NativeLinks.tsx), whether it was already open or not.
     */
    private static void asLink(Intent intent) {
        if (intent != null && NfcAdapter.ACTION_NDEF_DISCOVERED.equals(intent.getAction()) && intent.getData() != null) {
            intent.setAction(Intent.ACTION_VIEW);
        }
    }
}

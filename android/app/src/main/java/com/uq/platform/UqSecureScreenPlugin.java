package com.uq.platform;

import android.view.Window;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * UqSecureScreenPlugin — anti-capture / anti-enregistrement.
 * FLAG_SECURE empeche les screenshots, l'enregistrement d'ecran et
 * l'apercu dans le gestionnaire de taches sur les ecrans sensibles
 * (connexion, wallet, codes PIN, donnees personnelles).
 * Appele depuis JS : UqSecureScreen.setSecure({ secure: true|false })
 */
@CapacitorPlugin(name = "UqSecureScreen")
public class UqSecureScreenPlugin extends Plugin {

    @PluginMethod
    public void setSecure(PluginCall call) {
        Boolean secure = call.getBoolean("secure", true);
        if (secure == null) { call.reject("ARGS"); return; }
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            if (w == null) { call.reject("NO_WINDOW"); return; }
            if (secure) {
                w.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                w.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void isSecure(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            boolean secure = w != null
                && (w.getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0;
            JSObject ret = new JSObject();
            ret.put("secure", secure);
            call.resolve(ret);
        });
    }
}

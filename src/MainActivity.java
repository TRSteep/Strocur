package org.trsteep.strocur;

import android.app.Activity;
import android.os.*;
import android.webkit.*;
import android.graphics.Color;
import java.io.*;
import java.net.*;
import java.util.concurrent.*;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView view;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        view.setBackgroundColor(Color.rgb(244,246,250));
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(view);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v,i) -> {
                android.graphics.Insets b = i.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(b.left,b.top,b.right,b.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
            root.requestApplyInsets();
        }
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true);
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r){ return true; }
        });
        view.addJavascriptInterface(new Quotes(), "Android");
        view.loadUrl("file:///android_asset/index.html");
        if (Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::onBackPressed);
    }

    @Override public void onBackPressed(){
        view.evaluateJavascript("window.back ? back() : false", value -> {
            if (!"true".equals(value)) finish();
        });
    }
    @Override protected void onDestroy(){
        pool.shutdownNow();
        view.destroy();
        super.onDestroy();
    }

    public class Quotes {
        @JavascriptInterface public String snapshot(String code, String step){
            if (!code.matches("[A-Z]{3}") || !step.matches("1m|1h|1d|1wk|1mo")) return null;
            try (BufferedReader r = new BufferedReader(new InputStreamReader(
                    getAssets().open("history/"+code+"-"+step+".json"),"UTF-8"))){
                return r.readLine();
            } catch(IOException ignored){ return null; }
        }

        @JavascriptInterface public void request(int id, String code, String period){
            if (!code.matches("[A-Z]{3}") || !period.matches("1m:5d|1h:1mo|1d:1y|1wk:5y|1mo:max")) return;
            pool.execute(() -> {
                String result = "null";
                HttpURLConnection c = null;
                try {
                    String[] p = period.split(":");
                    URL url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/USD"+code+
                            "=X?interval="+p[0]+"&range="+p[1]);
                    c = (HttpURLConnection)url.openConnection();
                    c.setConnectTimeout(8000);
                    c.setReadTimeout(12000);
                    c.setRequestProperty("User-Agent","Mozilla/5.0 (Linux; Android) Strocur/1.0");
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"))){
                        StringBuilder b = new StringBuilder();
                        String line;
                        while ((line=reader.readLine())!=null) b.append(line);
                        JSONObject r = new JSONObject(b.toString()).getJSONObject("chart").getJSONArray("result").getJSONObject(0);
                        JSONObject m = r.getJSONObject("meta");
                        JSONObject data = new JSONObject();
                        data.put("t", r.getJSONArray("timestamp"));
                        data.put("v", r.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).getJSONArray("close"));
                        data.put("time", m.getLong("regularMarketTime"));
                        data.put("rate", m.getDouble("regularMarketPrice"));
                        result = data.toString();
                    }
                } catch(Exception e){ android.util.Log.w("Strocur",code+" "+period+" "+e); }
                finally { if(c!=null)c.disconnect(); }
                String js = "receive("+id+","+result+")";
                runOnUiThread(() -> { if(!isDestroyed())view.evaluateJavascript(js,null); });
            });
        }
    }
}

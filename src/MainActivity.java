package org.trsteep.strocur;

import android.app.Activity;
import android.content.res.Configuration;
import android.view.View;
import android.view.WindowInsetsController;
import android.os.*;
import android.webkit.*;
import android.graphics.Color;
import android.util.AtomicFile;
import java.io.*;
import java.net.*;
import java.util.concurrent.*;
import org.json.JSONObject;
import org.json.JSONArray;
import java.time.LocalDate;
import java.time.ZoneOffset;

public class MainActivity extends Activity {
    private WebView view;
    private volatile int themeMode;
    private volatile boolean night;
    private boolean dark(){
        return themeMode==2 || (themeMode==0 && night);
    }
    private void applyTheme(){
        boolean dark=dark();
        int color=dark?Color.rgb(14,20,32):Color.rgb(244,246,250);
        view.setBackgroundColor(color);
        getWindow().getDecorView().setBackgroundColor(color);
        if(Build.VERSION.SDK_INT<35){
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
        }
        if(Build.VERSION.SDK_INT>=30){
            int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                    WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark?0:mask,mask);
        }else{
            View decor=getWindow().getDecorView();
            int mask=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            decor.setSystemUiVisibility((decor.getSystemUiVisibility()&~mask)|(dark?0:mask));
        }
    }
    @Override public void onConfigurationChanged(Configuration config){
        super.onConfigurationChanged(config);
        night=(config.uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        applyTheme();
        view.evaluateJavascript("window.syncTheme && syncTheme()",null);
    }
    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        themeMode=getPreferences(MODE_PRIVATE).getInt("theme",0);
        night=(getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(view);
        setContentView(root);
        applyTheme();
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
        @JavascriptInterface public int theme(){return themeMode;}
        @JavascriptInterface public boolean isDark(){return dark();}
        @JavascriptInterface public void setThemeMode(int mode){
            if(mode<0 || mode>2)return;
            themeMode=mode;
            getPreferences(MODE_PRIVATE).edit().putInt("theme",mode).apply();
            runOnUiThread(()->{if(!isDestroyed())applyTheme();});
        }
        @JavascriptInterface public boolean online(){
            android.net.ConnectivityManager manager=getSystemService(android.net.ConnectivityManager.class);
            return manager!=null && manager.getActiveNetwork()!=null;
        }
        @JavascriptInterface public String version(){
            try { return getPackageManager().getPackageInfo(getPackageName(),0).versionName; }
            catch(Exception e){ return ""; }
        }
        @JavascriptInterface public String snapshot(String code, String step){
            if (!code.matches("[A-Z]{3}|DOGE") || !step.matches("1m|1h|1d|1wk|1mo")) return null;
            try (BufferedReader r = new BufferedReader(new InputStreamReader(
                    getAssets().open("history/"+code+"-"+step+".json"),"UTF-8"))){
                return r.readLine();
            } catch(IOException ignored){ return null; }
        }
        // App-private cache, separate files for each provider/currency/interval.
        private AtomicFile cacheFile(String key){
            if(!key.matches("(Y|FX|CBR|NBG|ECB)_([A-Z]{3}|DOGE)_(1m|1h|1d|1wk|1mo)"))return null;
            return new AtomicFile(new File(getFilesDir(),key));
        }
        @JavascriptInterface public String read(String key){
            AtomicFile file=cacheFile(key);
            if(file==null)return null;
            try(FileInputStream in=file.openRead()){
                if(in.getChannel().size()>1500000)return null;
                return new BufferedReader(new InputStreamReader(in,"UTF-8")).readLine();
            }catch(IOException ignored){return null;}
        }
        @JavascriptInterface public void write(String key,String data){
            AtomicFile file=cacheFile(key);
            if(file==null || data.length()>1500000)return;
            FileOutputStream out=null;
            try {
                JSONObject q=new JSONObject(data).getJSONObject("q");
                if(!key.startsWith(q.getString("source")+"_") || !(q.getDouble("rate")>0) ||
                    q.getLong("time")<=0 || q.getJSONArray("t").length()>12000 ||
                    q.getJSONArray("t").length()!=q.getJSONArray("v").length())return;
                out=file.startWrite();
                out.write(data.getBytes("UTF-8"));
                file.finishWrite(out);
            }catch(Exception e){if(out!=null)file.failWrite(out);android.util.Log.w("Strocur","Cache write failed");}
        }
        private String get(String url) throws Exception {
            HttpURLConnection conn=(HttpURLConnection)new URL(url).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(12000);
            conn.setRequestProperty("User-Agent","Mozilla/5.0 (Linux; Android) Strocur/"+version());
            try(BufferedReader in=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))){
                StringBuilder body=new StringBuilder();
                char[] buf=new char[8192];
                int n;
                while((n=in.read(buf))!=-1){
                    if(body.length()+n>2500000)throw new IOException("Response too large");
                    body.append(buf,0,n);
                }
                return body.toString();
            }finally{conn.disconnect();}
        }
        private JSONObject market(String code,String step,String range,long since) throws Exception {
            long now=System.currentTimeMillis()/1000;
            String window=since>0 && since<now ? "period1="+since+"&period2="+now : "range="+range;
            String symbol=code.matches("BTC|ETH|LTC|XRP|BNB|SOL|DOGE")?code+"-USD":"USD"+code+"=X";
            JSONObject r=new JSONObject(get("https://query1.finance.yahoo.com/v8/finance/chart/"+symbol+
                    "?interval="+step+"&"+window)).getJSONObject("chart").getJSONArray("result").getJSONObject(0);
            JSONObject m=r.getJSONObject("meta");
            return new JSONObject().put("time",m.getLong("regularMarketTime")).put("rate",m.getDouble("regularMarketPrice"))
                    .put("t",r.optJSONArray("timestamp")).put("v",r.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).optJSONArray("close"));
        }
        private JSONObject daily(String code,String source,String step,long since) throws Exception {
            LocalDate now=LocalDate.now(ZoneOffset.UTC);
            LocalDate start=step.equals("1mo")?LocalDate.of(1990,1,1):
                    step.equals("1wk")?now.minusYears(5):now.minusYears(1);
            if(since>start.toEpochDay()*86400L)start=LocalDate.ofEpochDay(since/86400);
            String group=step.equals("1mo")?"&group=month":step.equals("1wk")?"&group=week":"";
            String filter=source.equals("FX")?"":"&providers="+source;
            JSONArray rates=new JSONArray(get("https://api.frankfurter.dev/v2/rates?base=USD&quotes="+code+
                    "&from="+start+group+filter));
            if(rates.length()>12000)throw new IOException("Too many observations");
            JSONObject result=new JSONObject();
            for(String k:code.split(","))result.put(k,new JSONObject().put("t",new JSONArray()).put("v",new JSONArray()));
            for(int i=0;i<rates.length();i++){
                JSONObject row=rates.getJSONObject(i);
                JSONObject item=result.optJSONObject(row.getString("quote"));
                if(item==null || !"USD".equals(row.optString("base")) || !(row.optDouble("rate")>0))continue;
                long time=LocalDate.parse(row.getString("date")).toEpochDay()*86400L;
                item.getJSONArray("t").put(time);
                item.getJSONArray("v").put(row.getDouble("rate"));
                if(time>=item.optLong("time",0))item.put("time",time).put("rate",row.getDouble("rate"));
            }
            return result;
        }
        @JavascriptInterface public void request(int id,String code,String period,String source,long since){
            if(!code.matches(source.equals("Y")?"[A-Z]{3}|DOGE":"[A-Z]{3}(,[A-Z]{3}){0,7}") || !period.matches("1m:5d|1h:1mo|1d:1y|1wk:5y|1mo:max") ||
                    !source.matches("Y|FX|NBG|CBR|ECB"))return;
            pool.execute(()->{
                String result="null";
                try{
                    String[] p=period.split(":");
                    result=(source.equals("Y")?market(code,p[0],p[1],since):daily(code,source,p[0],since)).toString();
                }catch(Exception e){android.util.Log.w("Strocur",source+" "+code+" "+period+" "+e);}
                String js="receive("+id+",JSON.parse("+JSONObject.quote(result)+"))";
                runOnUiThread(()->{if(!isDestroyed())view.evaluateJavascript(js,null);});
            });
        }
    }
}

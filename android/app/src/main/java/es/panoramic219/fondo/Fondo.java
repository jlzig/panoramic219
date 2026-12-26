package es.panoramic219.fondo;

import android.app.WallpaperManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.os.Build;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/** Lógica común: catálogo, descarga y fondo de pantalla. La imagen siempre entera, con bandas negras. */
public final class Fondo {
    public static final String WEB = "https://www.panoramic219.es/";
    static final String DATOS = WEB + "data/photos.json";
    static final int JOB_ID = 219;

    public static final class Foto {
        public String id, file, titulo, lugar;
        public String etiqueta() { return lugar == null || lugar.isEmpty() ? titulo : titulo + " · " + lugar; }
    }

    private Fondo() {}

    public static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("ajustes", Context.MODE_PRIVATE);
    }

    /** "verticales" (por defecto) u "horizontales". */
    public static String tipo(Context c) {
        return prefs(c).getString("tipo", "verticales");
    }

    /** Clave de la última "foto nueva" vista, separada por tipo de foto. */
    public static String claveSemana(Context c) {
        return "semana_" + tipo(c);
    }

    // ---------- red ----------

    static byte[] bajar(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        con.setRequestProperty("User-Agent", "Panoramic219-Fondo/1.0 (Android)");
        try {
            if (con.getResponseCode() != 200) throw new Exception("HTTP " + con.getResponseCode());
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return out.toByteArray();
            }
        } finally {
            con.disconnect();
        }
    }

    public static List<Foto> catalogo(Context c) throws Exception {
        String json = new String(bajar(DATOS + "?t=" + System.currentTimeMillis()), "UTF-8");
        JSONObject raiz = new JSONObject(json);
        // Por defecto las panorámicas verticales (9:21), que encajan en la pantalla del móvil.
        JSONArray arr = "horizontales".equals(tipo(c)) ? null : raiz.optJSONArray("verticales");
        if (arr == null || arr.length() == 0) arr = raiz.getJSONArray("fotos");
        List<Foto> lista = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.getJSONObject(i);
            Foto f = new Foto();
            f.id = o.optString("id");
            f.file = o.optString("file");
            f.titulo = o.optString("titulo");
            f.lugar = o.isNull("lugar") ? "" : o.optString("lugar");
            if (!f.id.isEmpty() && !f.file.isEmpty()) lista.add(f);
        }
        // photos.json ya viene ordenado: la primera es la foto de la semana.
        return lista;
    }

    public static Bitmap imagen(Context c, Foto f) throws Exception {
        File dir = new File(c.getCacheDir(), "fotos");
        dir.mkdirs();
        File arch = new File(dir, f.file);
        if (!arch.exists() || arch.length() < 10000) {
            byte[] datos = bajar(WEB + "hd/" + URLEncoder.encode(f.file, "UTF-8").replace("+", "%20"));
            File tmp = new File(dir, f.file + ".part");
            try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(datos); }
            tmp.renameTo(arch);
            File[] todos = dir.listFiles();
            if (todos != null && todos.length > 8)
                for (File x : todos) if (!x.equals(arch)) x.delete();
        }
        Bitmap b = BitmapFactory.decodeFile(arch.getAbsolutePath());
        if (b == null) throw new Exception("Imagen no válida");
        return b;
    }

    // ---------- composición: imagen entera, centrada, bandas negras ----------

    static Bitmap componer(Context c, Bitmap foto) {
        DisplayMetrics dm = new DisplayMetrics();
        WindowManager wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        wm.getDefaultDisplay().getRealMetrics(dm);
        int w = Math.min(dm.widthPixels, dm.heightPixels);   // siempre vertical
        int h = Math.max(dm.widthPixels, dm.heightPixels);
        Bitmap lienzo = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(lienzo);
        cv.drawColor(Color.BLACK);
        float esc = Math.min((float) w / foto.getWidth(), (float) h / foto.getHeight());
        int fw = Math.round(foto.getWidth() * esc), fh = Math.round(foto.getHeight() * esc);
        int x = (w - fw) / 2, y = (h - fh) / 2;
        Paint p = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG);
        cv.drawBitmap(foto, null, new Rect(x, y, x + fw, y + fh), p);
        return lienzo;
    }

    public static void poner(Context c, Foto f) throws Exception {
        Bitmap foto = imagen(c, f);
        Bitmap fondo = componer(c, foto);
        WallpaperManager wpm = WallpaperManager.getInstance(c);
        boolean bloqueo = prefs(c).getBoolean("bloqueo", true);
        int flags = WallpaperManager.FLAG_SYSTEM | (bloqueo ? WallpaperManager.FLAG_LOCK : 0);
        wpm.setBitmap(fondo, null, true, flags);
        prefs(c).edit().putString("actual", f.id).putString("actualTexto", f.etiqueta())
                .putLong("ultimo", System.currentTimeMillis()).apply();
    }

    public static Foto azar(List<Foto> fotos, String evitar) {
        if (fotos.size() == 1) return fotos.get(0);
        Random r = new Random();
        Foto f;
        do { f = fotos.get(r.nextInt(fotos.size())); } while (f.id.equals(evitar));
        return f;
    }

    /** Llamado por la tarea periódica. Devuelve true si cambió el fondo. */
    public static boolean comprobar(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        String modo = p.getString("modo", "semana");
        if ("manual".equals(modo)) return false;
        List<Foto> fotos = catalogo(c);
        if (fotos.isEmpty()) return false;
        if ("semana".equals(modo)) {
            Foto ultima = fotos.get(0);
            if (ultima.id.equals(p.getString(claveSemana(c), ""))) return false;
            poner(c, ultima);
            p.edit().putString(claveSemana(c), ultima.id).apply();
            return true;
        }
        // "diario": una al azar cada 24 h
        long hace = System.currentTimeMillis() - p.getLong("ultimo", 0);
        if (hace < 23L * 3600 * 1000) return false;
        poner(c, azar(fotos, p.getString("actual", "")));
        return true;
    }

    // ---------- programación ----------

    public static void programar(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if ("manual".equals(prefs(c).getString("modo", "semana"))) {
            js.cancel(JOB_ID);
            return;
        }
        JobInfo.Builder b = new JobInfo.Builder(JOB_ID, new ComponentName(c, Tarea.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .setPeriodic(6L * 3600 * 1000);
        js.schedule(b.build());
    }
}

package es.panoramic219.fondo;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private List<Fondo.Foto> fotos = new ArrayList<>();
    private Fondo.Foto vista;
    private ImageView imagen;
    private TextView pie, estado;
    private Button bPoner, bOtra;
    private boolean ocupado;

    private int dp(float v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private Button boton(String texto, boolean principal) {
        Button b = new Button(this);
        b.setText(texto);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(principal ? Color.BLACK : Color.WHITE);
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(24));
        if (principal) g.setColor(Color.WHITE);
        else { g.setColor(Color.TRANSPARENT); g.setStroke(dp(1), Color.argb(120, 255, 255, 255)); }
        b.setBackground(g);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        lp.topMargin = dp(10);
        b.setLayoutParams(lp);
        return b;
    }

    private TextView texto(String s, float tam, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(tam);
        t.setTextColor(color);
        return t;
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        final SharedPreferences p = Fondo.prefs(this);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(20), dp(28), dp(20), dp(28));
        col.setBackgroundColor(Color.BLACK);

        TextView titulo = texto("Panoramic 21:9", 26, Color.WHITE);
        titulo.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        col.addView(titulo);
        col.addView(texto("Fondo de pantalla con las panorámicas de panoramic219.es", 14, Color.GRAY));

        imagen = new ImageView(this);
        imagen.setScaleType(ImageView.ScaleType.FIT_CENTER);
        imagen.setBackgroundColor(Color.rgb(17, 17, 17));
        imagen.setAdjustViewBounds(true);
        LinearLayout.LayoutParams li = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        li.topMargin = dp(20);
        imagen.setLayoutParams(li);
        imagen.setMinimumHeight(dp(140));
        imagen.setMaxHeight(dp(380));
        col.addView(imagen);

        pie = texto("Cargando…", 15, Color.WHITE);
        pie.setPadding(0, dp(8), 0, 0);
        col.addView(pie);

        bPoner = boton("Poner de fondo", true);
        bOtra = boton("Ver otra foto al azar", false);
        col.addView(bPoner);
        col.addView(bOtra);

        TextView secT = texto("Fotos", 13, Color.GRAY);
        secT.setPadding(0, dp(26), 0, dp(4));
        col.addView(secT);
        final RadioGroup tipos = new RadioGroup(this);
        String[][] ts = {{"verticales", "Verticales (llenan la pantalla del móvil)"}, {"horizontales", "Horizontales 21:9 (con bandas negras)"}};
        for (int i = 0; i < ts.length; i++) {
            RadioButton r = new RadioButton(this);
            r.setId(200 + i);
            r.setText(ts[i][1]);
            r.setTextColor(Color.WHITE);
            r.setTextSize(15);
            r.setTag(ts[i][0]);
            tipos.addView(r);
            if (ts[i][0].equals(Fondo.tipo(this))) r.setChecked(true);
        }
        tipos.setOnCheckedChangeListener((g, id) -> {
            p.edit().putString("tipo", (String) g.findViewById(id).getTag()).apply();
            fotos = new ArrayList<>();
            vista = null;
            imagen.setImageDrawable(null);
            pie.setText("Cargando…");
            cargar();
        });
        col.addView(tipos);

        TextView sec = texto("Cambio automático", 13, Color.GRAY);
        sec.setPadding(0, dp(26), 0, dp(4));
        col.addView(sec);

        final RadioGroup grupo = new RadioGroup(this);
        String[][] modos = {{"semana", "La foto más nueva, en cuanto se publique"}, {"diario", "Una foto distinta cada día"}, {"manual", "No cambiar sola"}};
        String modo = p.getString("modo", "semana");
        for (int i = 0; i < modos.length; i++) {
            RadioButton r = new RadioButton(this);
            r.setId(100 + i);
            r.setText(modos[i][1]);
            r.setTextColor(Color.WHITE);
            r.setTextSize(15);
            r.setTag(modos[i][0]);
            grupo.addView(r);
            if (modos[i][0].equals(modo)) r.setChecked(true);
        }
        grupo.setOnCheckedChangeListener((g, id) -> {
            String m = (String) g.findViewById(id).getTag();
            p.edit().putString("modo", m).apply();
            Fondo.programar(this);
        });
        col.addView(grupo);

        CheckBox bloqueo = new CheckBox(this);
        bloqueo.setText("Usarla también en la pantalla de bloqueo");
        bloqueo.setTextColor(Color.WHITE);
        bloqueo.setTextSize(15);
        bloqueo.setChecked(p.getBoolean("bloqueo", true));
        bloqueo.setOnCheckedChangeListener((v, si) -> p.edit().putBoolean("bloqueo", si).apply());
        LinearLayout.LayoutParams lb = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lb.topMargin = dp(10);
        bloqueo.setLayoutParams(lb);
        col.addView(bloqueo);

        TextView nota = texto("La foto se muestra siempre entera, sin recortes; si no encaja, con bandas negras.", 13, Color.GRAY);
        nota.setPadding(0, dp(14), 0, 0);
        col.addView(nota);

        estado = texto("", 13, Color.GRAY);
        estado.setPadding(0, dp(6), 0, 0);
        col.addView(estado);

        TextView web = texto("Ver en panoramic219.es  →", 15, Color.WHITE);
        web.setPadding(0, dp(22), 0, 0);
        web.setGravity(Gravity.START);
        web.setOnClickListener(v -> abrir(vista != null ? Fondo.WEB + "foto/" + Uri.encode(vista.id) + "/" : Fondo.WEB));
        col.addView(web);

        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Color.BLACK);
        sv.addView(col);
        setContentView(sv);

        bPoner.setOnClickListener(v -> poner());
        bOtra.setOnClickListener(v -> {
            if (!fotos.isEmpty()) mostrar(Fondo.azar(fotos, vista != null ? vista.id : ""));
        });
        imagen.setOnClickListener(v -> { if (vista != null) abrir(Fondo.WEB + "foto/" + Uri.encode(vista.id) + "/"); });

        Fondo.programar(this);
        actualizarEstado();
        cargar();
    }

    private void actualizarEstado() {
        String a = Fondo.prefs(this).getString("actualTexto", "");
        estado.setText(a.isEmpty() ? "" : "Fondo actual: " + a);
    }

    private void cargar() {
        new Thread(() -> {
            try {
                List<Fondo.Foto> l = Fondo.catalogo(this);
                ui.post(() -> {
                    fotos = l;
                    if (!l.isEmpty()) mostrar(l.get(0));
                });
            } catch (Exception e) {
                ui.post(() -> pie.setText("Sin conexión con panoramic219.es"));
            }
        }).start();
    }

    private void mostrar(Fondo.Foto f) {
        vista = f;
        boolean semana = !fotos.isEmpty() && fotos.get(0).id.equals(f.id);
        pie.setText((semana ? "La más nueva · " : "") + f.etiqueta());
        new Thread(() -> {
            try {
                Bitmap b = Fondo.imagen(this, f);
                ui.post(() -> { if (vista == f) imagen.setImageBitmap(b); });
            } catch (Exception e) { /* se queda la anterior */ }
        }).start();
    }

    private void poner() {
        if (vista == null || ocupado) return;
        ocupado = true;
        bPoner.setEnabled(false);
        bPoner.setText("Poniendo…");
        final Fondo.Foto f = vista;
        new Thread(() -> {
            String msg;
            try {
                Fondo.poner(this, f);
                if (!fotos.isEmpty() && fotos.get(0).id.equals(f.id))
                    Fondo.prefs(this).edit().putString(Fondo.claveSemana(this), f.id).apply();
                msg = "Listo: " + f.titulo;
            } catch (Exception e) {
                msg = "No se pudo poner el fondo: " + e.getMessage();
            }
            final String m = msg;
            ui.post(() -> {
                ocupado = false;
                bPoner.setEnabled(true);
                bPoner.setText("Poner de fondo");
                actualizarEstado();
                Toast.makeText(this, m, Toast.LENGTH_SHORT).show();
            });
        }).start();
    }

    private void abrir(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { }
    }
}

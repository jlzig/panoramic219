package es.panoramic219.fondo;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Tarea periódica (cada ~6 h, con red): pone la foto nueva del sábado o cambia la diaria. */
public class Tarea extends JobService {
    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(() -> {
            boolean reintentar = false;
            try {
                Fondo.comprobar(getApplicationContext());
            } catch (Exception e) {
                reintentar = true;
            }
            jobFinished(params, reintentar);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}

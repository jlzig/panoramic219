/* Configuración de la web Panoramic 21:9
   Estadísticas: Umami Cloud (sin cookies, sin banner).
   Pega aquí el "Website ID" de tu sitio en https://cloud.umami.is
   Mientras esté vacío no se carga nada ni se registra nada. */
window.PANORAMIC_CONFIG = {
  /* Aviso por email de fotos nuevas (follow.it).
     Pega aquí la dirección "action" del formulario que te da follow.it
     (algo como https://api.follow.it/subscription-form/XXXX/8).
     Mientras esté vacío, el formulario no se muestra y solo queda el enlace RSS. */
  notify: {
    pageUrl: "https://follow.it/panoramic-21-9",
    formAction: "https://api.follow.it/subscription-form/RUE1SDhNNDJ1UDFSTFUxbFNia2ZsSERpUFBZVG8raGwyUGdEaXhwSlo2R09pTmlPZWg0a3FndStudWJ5ajhtaWFpcTVDNmJzWUFQWDJiVktVbWVxM3ZxZE1obHYzWW1raGNLK2NTUTFmMmFZQjNjN2V1V3NPbVZDWXF1cmhHN218RmIySTlYOHQ2YWN3aXFheXAwZGQ0emRsUUI2eW8zc3RaNGFjRHZMcE5JMD0=/8",
    // true = la confirmación de follow.it se abre en otra pestaña (por si el envío en segundo plano no funcionara)
    newTab: false
  },
  analytics: {
    provider: "umami",
    websiteId: "46fa60cb-d55e-465f-940f-136ba4a7a21f",
    src: "https://cloud.umami.is/script.js"
  }
};

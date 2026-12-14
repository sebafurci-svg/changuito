// Configuración de Changuito.
// 1) firebase: pegá acá la configuración de tu app web de Firebase (Configuración del proyecto > Tus apps > Configuración del SDK).
//    Si lo dejás vacío, la app funciona igual, pero lee tickets y carteles sin IA (menos preciso).
// 2) geminiModel: modelo de Gemini a usar. "gemini-flash-latest" apunta siempre al Flash más nuevo.
// 4) preciosBase: de dónde baja la app los precios oficiales (no hace falta tocarlo).
// 3) promosUrl: opcional. Link "raw" a un promos.json para actualizar las promos sin reinstalar la app.
export default {
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    messagingSenderId: "",
    appId: ""
  },
  geminiModel: "gemini-flash-latest",
  promosUrl: "",
  // Precios oficiales del SEPA, publicados todos los días por tu GitHub (rama "datos").
  // __REPO__ se completa solo al compilar en GitHub.
  preciosBase: "https://raw.githubusercontent.com/__REPO__/datos/"
};

// Configuración de Changuito.
// 1) firebase: pegá acá la configuración de tu app web de Firebase (Configuración del proyecto > Tus apps > Configuración del SDK).
//    Si lo dejás vacío, la app funciona igual, pero lee tickets y carteles sin IA (menos preciso).
// 2) geminiModel: modelo de Gemini a usar ("-latest" apunta siempre al más nuevo).
// 4) preciosBase: de dónde baja la app los precios oficiales (no hace falta tocarlo).
// 3) promosUrl: opcional. Link "raw" a un promos.json para actualizar las promos sin reinstalar la app.
export default {
  firebase: {
    apiKey: "AIzaSyBi4uO3Y0JxtCbBMGSPQyaFNxdL4o4dmmw",
    authDomain: "changuito-8ab14.firebaseapp.com",
    projectId: "changuito-8ab14",
    storageBucket: "changuito-8ab14.firebasestorage.app",
    messagingSenderId: "482359248768",
    appId: "1:482359248768:web:3e3f6cca4d3c692c06a365"
  },
  // Modelo rápido de Gemini; si falla, prueba con el de respaldo (más lento y preciso).
  geminiModel: "gemini-flash-lite-latest",
  geminiRespaldo: "gemini-flash-latest",
  // Token de depuración de la Verificación de aplicaciones (App Check), registrado en la consola de Firebase.
  // Si alguien lo usa de más, borralo en Firebase > App Check > Apps > Administrar tokens de depuración y creá otro.
  appCheckDebugToken: "f44871fe-f966-4aa8-959c-7333063587c2",
  promosUrl: "",
  // Precios oficiales del SEPA, publicados todos los días por tu GitHub (rama "datos").
  // __REPO__ se completa solo al compilar en GitHub.
  preciosBase: "https://raw.githubusercontent.com/__REPO__/datos/"
};

/** The commit the app was built from, set by Vite at build time. */
declare const __BUILD__: string;

/** A file's text, as Vite imports it with the ?raw suffix. */
declare module '*?raw' {
  const text: string;
  export default text;
}

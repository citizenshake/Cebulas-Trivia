/* =====================================================================
   BRANDING — everything about the look lives in this one file.
   ---------------------------------------------------------------------
   To re-brand:
     1. Put the new logo file in the "img" folder (PNG, JPG or SVG).
     2. Change "logo" below to its file name, e.g. "img/cebulas-logo.png".
     3. Change the colors (any CSS color, like "#c8412c").
     4. To change fonts, drop the font files in "fonts" and update "fonts".
   Save the file and refresh the page. That's it.
   ===================================================================== */
window.BRAND = {
  name: "Cebula's",
  title: "Cebula's Trivia Night",
  tagline: "Pizza & Bar · DuPont, PA",
  logo: "img/logo-placeholder.svg",

  // Fun lines shown on the TV welcome screen (one is picked at random).
  welcomeLines: [
    "Grab a pen, a pint and a team name!",
    "Slice of pizza in one hand, pencil in the other.",
    "Phones down, brains on. Trivia starts soon!",
  ],

  colors: {
    background:   "#1a0f0a", // dark wood
    backgroundAlt:"#2a1810", // lighter wood
    panel:        "#33201a", // cards and boxes
    panelLine:    "#5a3a2a", // borders
    primary:      "#f5a623", // amber beer, main highlight
    primaryText:  "#1a0f0a", // text on top of the primary color
    secondary:    "#d2472f", // pizza-sauce red
    accent:       "#7fb069", // basil green
    text:         "#fff3dc", // cream text
    muted:        "#cdb293", // softer text
    correct:      "#5fd068", // right answer
    warning:      "#ff6b4a", // timer running out
  },

  fonts: {
    heading: { family: "Alfa Slab One", files: [{ src: "fonts/AlfaSlabOne.woff2", weight: 400 }] },
    body: {
      family: "Nunito",
      files: [
        { src: "fonts/Nunito-400.woff2", weight: 400 },
        { src: "fonts/Nunito-700.woff2", weight: 700 },
        { src: "fonts/Nunito-800.woff2", weight: 800 },
      ],
    },
  },
};

/* ---- You don't need to edit below this line. It applies the settings above. ---- */
(function applyBrand() {
  const b = window.BRAND;
  const root = document.documentElement.style;
  for (const [key, value] of Object.entries(b.colors)) {
    root.setProperty("--" + key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()), value);
  }
  let css = "";
  for (const role of ["heading", "body"]) {
    const f = b.fonts[role];
    for (const file of f.files || []) {
      css += `@font-face{font-family:"${f.family}";src:url("${file.src}");font-weight:${file.weight};font-display:swap;}`;
    }
  }
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  root.setProperty("--font-heading", `"${b.fonts.heading.family}", Georgia, serif`);
  root.setProperty("--font-body", `"${b.fonts.body.family}", "Segoe UI", Arial, sans-serif`);

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-brand]").forEach((el) => {
      const k = el.getAttribute("data-brand");
      if (k === "logo") el.src = b.logo;
      else if (b[k] != null) el.textContent = b[k];
    });
  });
})();

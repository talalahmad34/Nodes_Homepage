// Runs before the first paint, ahead of the app's own bundle: colours the page with the
// last used background so a new tab doesn't flash white.
try {
  document.documentElement.style.backgroundColor =
    localStorage.getItem("netgrid_page_color") || "#050506";
} catch {
  document.documentElement.style.backgroundColor = "#050506";
}

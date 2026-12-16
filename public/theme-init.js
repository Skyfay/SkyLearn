// Dark is the default. "light" in localStorage (key skylearn-theme) switches before React starts.
try {
  if (localStorage.getItem("skylearn-theme") === "light") document.documentElement.classList.remove("dark")
} catch {
  // Storage blocked: keep the default.
}

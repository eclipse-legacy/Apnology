"use client";

const THEME_STORAGE_KEY = "apnology-theme";

export default function ThemeToggle() {
  function toggleTheme() {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch (error) {
      console.warn("Could not save the theme preference", error);
    }
  }

  return (
    <button
      aria-label="Switch between light and dark mode"
      className="theme-toggle"
      onClick={toggleTheme}
      title="Switch between light and dark mode"
      type="button"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3a9 9 0 1 0 0 18V3Z" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    </button>
  );
}

const themeToggle = document.getElementById('theme-toggle');
const themeMeta = document.querySelector('meta[name="theme-color"]');
function updateThemeButton() {
  const theme = document.documentElement.dataset.theme;
  themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  themeMeta.setAttribute('content', theme === 'dark' ? '#0f0a0a' : '#fbf8f8');
}
updateThemeButton();
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('transcriber-theme', next); } catch (e) { /* storage optional */ }
  updateThemeButton();
});

const DARK_QUERY = '(prefers-color-scheme: dark)';

// Mirrors the OS preference onto the `.dark` class the tokens key off.
export function syncSystemTheme(): () => void {
  const media = window.matchMedia(DARK_QUERY);

  const apply = (matches: boolean): void => {
    document.documentElement.classList.toggle('dark', matches);
  };

  apply(media.matches);
  const listener = (event: MediaQueryListEvent): void => {
    apply(event.matches);
  };
  media.addEventListener('change', listener);

  return () => {
    media.removeEventListener('change', listener);
  };
}

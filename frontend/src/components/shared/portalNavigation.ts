import { useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

export function usePortalTab<T extends string>(tabs: readonly T[]) {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((name) => name === params.get('tab')) ?? tabs[0];

  function setTab(next: T, options?: Record<string, string>) {
    if (next === tab && !options) return;
    const search = new URLSearchParams(params);
    search.delete('filter');
    search.delete('location');
    if (next === tabs[0]) search.delete('tab');
    else search.set('tab', next);
    for (const [key, value] of Object.entries(options ?? {})) search.set(key, value);
    if (search.toString() !== params.toString()) setParams(search);
  }

  return { tab, setTab, params };
}

// Keep opaque pagination tokens in the history entry, outside shared URLs.
export function usePortalPages() {
  const location = useLocation();
  const navigate = useNavigate();
  const pages: (string | undefined)[] = location.state?.pages ?? [undefined];

  function setPages(next: (string | undefined)[]) {
    navigate(location.pathname + location.search, { state: { ...location.state, pages: next } });
  }

  return { pages, setPages };
}

export function usePortalBackspace(signedIn: boolean) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!signedIn) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Backspace' || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return;

      event.preventDefault();
      if (!event.repeat && window.history.state?.idx > 0) navigate(-1);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, signedIn]);
}

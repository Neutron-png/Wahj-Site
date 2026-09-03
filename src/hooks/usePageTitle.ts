import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Sets the document title for app pages. */
export function usePageTitle(title: string) {
  const location = useLocation();
  useEffect(() => {
    document.title = title.includes('WAHJ') ? title : `${title} — WAHJ`;
  }, [title, location.key]);
}

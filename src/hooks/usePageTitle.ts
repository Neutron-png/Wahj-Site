import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** by-7ot el document title lel pages bta3et el app. */
export function usePageTitle(title: string) {
  const location = useLocation();
  useEffect(() => {
    document.title = title.includes('WAHJ') ? title : `${title} — WAHJ`;
  }, [title, location.key]);
}

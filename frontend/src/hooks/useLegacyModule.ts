import { useEffect, useState } from 'react';
import { legacyModuleApi, type LegacyModule } from '../api/authApi';

export function useLegacyModule<T>(module: LegacyModule) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    legacyModuleApi.list(module).then((data) => {
      if (active) setRows(data as T[]);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load data from the server.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [module]);

  return { rows, loading, error };
}

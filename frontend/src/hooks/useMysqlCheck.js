import { useEffect, useState } from 'react';
import { verifyWithMysql } from '../utils/verify.js';

/** Re-runs a single SELECT on the real database and compares the two results. */
export function useMysqlCheck(verifiable) {
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!verifiable) return undefined;
    const controller = new AbortController();
    verifyWithMysql(verifiable, controller.signal).then((check) => {
      if (!controller.signal.aborted) setAnswer({ verifiable, check });
    });
    return () => controller.abort();
  }, [verifiable]);

  if (!verifiable) return null;
  return answer?.verifiable === verifiable ? answer.check : { status: 'checking' };
}

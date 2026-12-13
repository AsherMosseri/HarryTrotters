// "Shared with Stallyn Scout with your name": the small line on the match
// and pit scouting screens when a partner's site can read our scouting
// (functions/shared/scoutExport.js). Asked from the server once per visit
// (scoutPartners 'sharing', names only, for everyone on the team) and kept on
// this device, so it still shows on bad Wi-Fi.
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { shareLine } from '../../../functions/shared/scoutExport.js';

const KEY = 'scout-sharing-v1';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && Array.isArray(v.match) && Array.isArray(v.pit) ? v : { match: [], pit: [] };
  } catch {
    return { match: [], pit: [] };
  }
};

// { match: [names], pit: [names], refresh }.
export function useSharing(api) {
  const [sharing, setSharing] = useState(read);
  const refresh = useCallback(async () => {
    const r = await api?.scoutPartners?.('sharing').catch(() => null);
    if (!r || r.error || !Array.isArray(r.match) || !Array.isArray(r.pit)) return;
    const next = { match: r.match.filter((n) => typeof n === 'string'), pit: r.pit.filter((n) => typeof n === 'string') };
    setSharing(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private window or full storage: it's asked again next time.
    }
  }, [api]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { ...sharing, refresh };
}

export function SharedLine({ names = [] }) {
  const line = shareLine(names);
  if (!line) return null;
  return (
    <p className="s2-shared muted small" role="note">
      <Icon name="link" size={14} /> <span>{line}. Notes stay on our team.</span>
    </p>
  );
}

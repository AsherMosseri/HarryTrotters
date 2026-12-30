import { useState } from 'react';
import { useGifSearch } from '../components/chat/Pickers.jsx';

// Look up GIFs just to see them: nothing is sent or saved. Tap one to see it
// big, with its title, size and a link to copy.
export default function GifLookup() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [copied, setCopied] = useState(false);
  const { results, status } = useGifSearch(q, 48);
  const big = open && (open.images.original || open.images.downsized);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(big.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="gif-lookup">
      <p className="muted">Just for looking. Nothing here is sent to anyone.</p>
      <input
        className="input"
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(null);
        }}
        placeholder="Search GIFs"
        aria-label="Search GIFs"
      />
      {open && (
        <div className="gif-lookup-big">
          <img src={big.url} alt={open.title || 'GIF'} width={Number(big.width) || undefined} height={Number(big.height) || undefined} />
          <div className="gif-lookup-meta">
            <b>{open.title || 'GIF'}</b>
            <span className="muted small">
              {big.width} × {big.height}
              {big.size ? `, ${(Number(big.size) / 1e6).toFixed(1)} MB` : ''}
              {open.rating ? `, rated ${open.rating.toUpperCase()}` : ''}
            </span>
            <div className="row gap">
              <button className="btn small-btn" onClick={copy}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button className="btn small-btn" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="gif-grid gif-lookup-grid">
        {results.map((g) => (
          <button key={g.id} className={open?.id === g.id ? 'on' : ''} onClick={() => setOpen(g)} aria-label={g.title || 'GIF'}>
            <img src={g.images.fixed_width?.url || g.images.fixed_width_small?.url} alt="" loading="lazy" />
          </button>
        ))}
        {status === 'loading' && !results.length && <p className="muted small">Loading…</p>}
        {status === 'error' && <p className="muted small">Couldn’t reach GIPHY. Check the connection.</p>}
        {status === 'ready' && !results.length && <p className="muted small">No GIFs found.</p>}
      </div>
      <p className="giphy-credit">Powered by GIPHY</p>
    </section>
  );
}

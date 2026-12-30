import { useSyncExternalStore } from 'react';
import { COIN_STYLES, coinLabel, coinTitle, exactCoins, formatCoins, getCoinStyle, setCoinStyle, signedCoins, subscribeCoinStyle, tinyCoins } from '../coinFormat.js';

// This device's coin number style (Appearance → Coin numbers). Every
// component that shows coins reads it here, so a change shows everywhere at
// once (a shared store, like a context that needs no provider).
export function useCoinStyle() {
  return useSyncExternalStore(subscribeCoinStyle, getCoinStyle, getCoinStyle);
}

// Formatters in this device's style: c.n(1234) "1,234", c.signed(-5) "−5",
// c.title(n) the exact number for a hover when the style hides it,
// c.label(text) a history label with its coin amount in the style, and
// c.exact(n) (always with commas, for confirm dialogs).
export function useCoinFormat() {
  const style = useCoinStyle();
  return {
    style,
    n: (n) => formatCoins(n, style),
    signed: (n) => signedCoins(n, style),
    title: (n) => coinTitle(n, style),
    label: (text) => coinLabel(text, style),
    exact: exactCoins,
  };
}

// A coin amount as text (a <span>, or `as="b"`): a long-press or hover shows
// the exact number when the text hides it. max: the most characters it may
// take (a balance header, a small tile); longer than that is written tiny
// ("2.8t", "77 zeros"), with the exact number on hover.
export function CoinNum({ n, signed = false, max = 0, as: Tag = 'span', className, ...rest }) {
  const style = useCoinStyle();
  let text = signed ? signedCoins(n, style) : formatCoins(n, style);
  let title = coinTitle(n, style);
  if (max > 0 && text.length > max) {
    const tiny = tinyCoins(n);
    text = signed && Number(n) > 0 ? `+${tiny}` : tiny;
    title = coinTitle(n, 'short', tiny);
  }
  return (
    <Tag className={className} title={title} {...rest}>
      {text}
    </Tag>
  );
}

// Appearance → Coin numbers: 1,234 · 1234 · 1.2k (the default), for this device.
export function CoinFormatSetting() {
  const style = useCoinStyle();
  return (
    <div className="appearance-row coin-format-row">
      <div>
        <b>Coin numbers</b>
        <span className="muted small">
          {style === 'short' ? 'Short. Hold or hover a number for the exact amount.' : style === 'plain' ? 'No commas.' : 'With commas.'}
        </span>
      </div>
      <div className="seg" role="radiogroup" aria-label="Coin numbers">
        {COIN_STYLES.map(([id, label, name]) => (
          <button
            key={id}
            role="radio"
            aria-checked={style === id}
            aria-label={`${name}: ${label}`}
            className={style === id ? 'on' : ''}
            onClick={() => setCoinStyle(id)}
          >
            <span className="mono">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

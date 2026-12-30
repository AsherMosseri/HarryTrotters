import { ownIcon } from '../../functions/shared/wishlist.js';
import { useV4 } from '../controls.js';
import { Icon } from './shell/icons.jsx';

// A wishlist category's icon. 4.0: ours are the app's icons; an emoji somebody
// picked stays. 3.12: the emoji, as before.
export function CatIcon({ cat, size = 16 }) {
  const four = useV4();
  const own = four ? ownIcon(cat) : '';
  return own ? <Icon name={own} size={size} /> : cat.icon || '✨';
}

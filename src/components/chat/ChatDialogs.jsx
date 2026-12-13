// The chat's dialogs (a new or edited channel, a new DM, team emoji and
// stickers), shared by the conversation (ChatView) and 4.0's chat list on a
// phone (ChatHomePage), which opens them without a conversation on screen.
import { ChannelDialog, NewDmDialog, slugChannel } from './Panels.jsx';
import { EmojiManager, StickerManager } from './Pickers.jsx';

// dialog: { type: 'channel', channel? } | { type: 'dm' } | { type: 'emoji' } | { type: 'stickers' } | null
export default function ChatDialogs({ dialog, setDialog, convs, api, roster, actor, chanWaiting = 0, onReviewChannels, currentKey, setCurrent, teamEmoji = [], stickers = [] }) {
  if (!dialog) return null;
  const moveChannel = (channel, dir) => {
    const ordered = [...convs.channels];
    const i = ordered.findIndex((c) => c.id === channel.id);
    const j = i + dir;
    if (j < 0 || j >= ordered.length) return;
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    ordered.forEach((c, k) => c.order !== k && api.saveChannel(c.id, { order: k }));
  };
  if (dialog.type === 'channel')
    return (
      <ChannelDialog
        waiting={dialog.channel ? 0 : chanWaiting}
        onReview={() => {
          setDialog(null);
          onReviewChannels?.();
        }}
        channel={dialog.channel}
        channels={convs.channels}
        onClose={() => setDialog(null)}
        onMove={(dir) => moveChannel(dialog.channel, dir)}
        onDelete={() => {
          api.saveChannel(dialog.channel.id, { deleted: true });
          if (currentKey === dialog.channel.key) setCurrent('general');
          setDialog(null);
        }}
        onSave={async (data) => {
          if (dialog.channel) await api.saveChannel(dialog.channel.id, data);
          else {
            // New channels get an id from their name (kept if renamed later).
            let id = slugChannel(data.name);
            const ids = new Set(convs.allChannelIds);
            for (let n = 2; ids.has(id); n++) id = `${slugChannel(data.name)}-${n}`;
            await api.saveChannel(id, { ...data, order: convs.channels.length, deleted: false });
            setCurrent(id);
          }
          setDialog(null);
        }}
      />
    );
  if (dialog.type === 'dm')
    return (
      <NewDmDialog
        roster={roster}
        actor={actor}
        onClose={() => setDialog(null)}
        onStart={async (names, name) => {
          const key = await api.openDm(names, name);
          setDialog(null);
          if (key) setCurrent(key);
        }}
      />
    );
  if (dialog.type === 'emoji') return <EmojiManager teamEmoji={teamEmoji} api={api} onClose={() => setDialog(null)} />;
  if (dialog.type === 'stickers') return <StickerManager stickers={stickers} api={api} onClose={() => setDialog(null)} />;
  return null;
}

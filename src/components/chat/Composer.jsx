import { openGames } from './GamesPicker.jsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { SUBTEAMS, SUBTEAM_COLORS } from '../../config.js';
import { useControls } from '../../controls.js';
import { preparePhoto } from '../../util.js';
import { getDraft, onDraftRestored, setDraft } from '../../drafts.js';
import { Avatar, CloseIcon, PlainName, PlusIcon, StatusDot, usePeople } from '../common.jsx';
import { nameMatches } from '../../../functions/shared/displayNames.js';
import { prefixLines, wrapSelection } from './format.jsx';
import { emojiList, loadEmoji, rememberEmoji, searchEmoji } from './emoji.js';
import { EmojiPicker, GifPicker, PollDialog, StandupDialog, StickerPicker } from './Pickers.jsx';
import { arcadeNote, matchCommands, parseCommand, runCommand } from '../../commands.js';
import { arcadeCommand } from '../../../functions/shared/arcadeHome.js';
import { CommandOption } from './Commands.jsx';
import { whatIs } from './Message.jsx';
import { relTime } from '../../util.js';
import { alertDialog } from '../Dialogs.jsx';
import { openGame } from '../games/launch.js';
import { askOptions } from '../../requestCommand.js';
import { loanOptions } from '../../loanCommand.js';
import { groupKind } from '../../groups.js';
import { NEEDS_CONNECTION, useNeedsConnection } from '../../connection.js';

// A /give's key: the same when the same text is sent again (a double tap, or a
// retry after it didn't answer), so the server pays it once; new after it goes
// through or the text changes.
const newKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

// The formatting bar: [label, title, what it does].
const FORMATS = [
  ['B', 'Bold', ['wrap', '**']],
  ['I', 'Italic', ['wrap', '*']],
  ['BI', 'Bold italic', ['wrap', '***']],
  ['U', 'Underline', ['wrap', '__']],
  ['S', 'Strikethrough', ['wrap', '~~']],
  ['H1', 'Big heading', ['line', '# ']],
  ['H2', 'Medium heading', ['line', '## ']],
  ['H3', 'Small heading', ['line', '### ']],
  ['small', 'Small gray text', ['line', '-# ']],
  ['❝', 'Quote', ['line', '> ']],
  ['•', 'List', ['line', '- ']],
  ['</>', 'Code', ['wrap', '`']],
  ['{ }', 'Code block', ['wrap', '```\n', '\n```']],
  ['▒', 'Spoiler (hidden until tapped)', ['wrap', '||']],
];

// Unsent messages, per conversation, on this device (src/drafts.js): they're
// still there when you come back from another channel or tab.

export default function Composer({
  conv,
  label,
  actor,
  isManager,
  roster,
  // A DM's people: @ suggests only them there.
  members,
  tasks,
  api,
  replyTo,
  editing,
  onDone,
  teamEmoji: allTeamEmoji,
  stickers = [],
  onManageStickers,
  onManageEmoji,
  onTyping,
  isDm,
  // Slash commands: onNote shows a note only you see; useCommand ("/name ")
  // fills the box (from /help).
  onNote = () => {},
  useCommand,
  // Coins and games live in #arcade (3.2): opens it, the command in its draft.
  onGoArcade,
  // 4.0's Arcade (arcade/ArcadePage.jsx), when it's on: a game command opens
  // its start sheet there, a coin command (/daily, /work, /beg, /rob) runs in
  // #arcade and the Arcade shows what happened. onArcade(route).
  onArcade = null,
  // 4.0: "+", the box and a camera button (Send shows once there's something
  // to send); autoFocus: the box is ready when the conversation opens.
  v4 = false,
  autoFocus = false,
}) {
  const people = usePeople();
  // Asher's Controls: features switched off don't show up here at all.
  const controlsNow = useControls();
  const feat = controlsNow.isOn;
  const teamEmoji = feat('teamEmoji') ? allTeamEmoji : [];
  const [text, setText] = useState(() => getDraft(conv));
  const [taskIds, setTaskIds] = useState([]);
  const [photo, setPhoto] = useState(null); // { file, preview }
  // The preview is a blob URL: let it go when the photo changes, is sent or removed.
  useEffect(() => {
    const url = photo?.preview;
    return url ? () => URL.revokeObjectURL(url) : undefined;
  }, [photo?.preview]);
  const [suggest, setSuggest] = useState(null); // { kind: '@' | '#' | ':', query, start, end }
  const [active, setActive] = useState(0);
  const [sending, setSending] = useState(false);
  const offline = useNeedsConnection();
  const [panel, setPanel] = useState(null); // 'gif' | 'emoji' | 'poll'
  const [formatBar, setFormatBar] = useState(false);
  const [emojiReady, setEmojiReady] = useState(!!emojiList());
  const box = useRef(null);
  // 4.0: ready to type when the conversation opens, with a real keyboard
  // only. On a phone or tablet the keyboard waits for a tap on the box, so
  // the conversation isn't half covered the moment it opens.
  useEffect(() => {
    if (autoFocus && !globalThis.matchMedia?.('(pointer: coarse)').matches) box.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fileInput = useRef(null);
  const anyFileInput = useRef(null);
  const [upload, setUpload] = useState(null); // { name, progress }
  const [pollQuestion, setPollQuestion] = useState('');
  const caretAfterUpdate = useRef(null);

  useEffect(() => {
    if (editing) {
      setText(editing.text || '');
      setTaskIds(editing.taskIds || []);
      box.current?.focus();
    }
  }, [editing]);
  useEffect(() => {
    if (replyTo) box.current?.focus();
  }, [replyTo]);
  // A command picked from /help.
  useEffect(() => {
    if (!useCommand) return;
    const t = `/${useCommand.name} `;
    setText(t);
    caretAfterUpdate.current = [t.length, t.length];
  }, [useCommand]);
  // Put the cursor where it belongs after inserting text, before the next keystroke lands.
  useLayoutEffect(() => {
    const pos = caretAfterUpdate.current;
    if (pos === null || !box.current) return;
    caretAfterUpdate.current = null;
    box.current.focus();
    box.current.setSelectionRange(pos[0], pos[1]);
  }, [text]);
  useEffect(() => {
    if (!editing) setDraft(conv, text);
  }, [conv, text, editing]);
  // A message refused after the box cleared comes back here (if the box is still empty).
  useEffect(
    () =>
      onDraftRestored((c, t) => {
        if (c === conv && !editing) setText((now) => (now.trim() ? now : t));
      }),
    [conv, editing],
  );
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    // Empty: one line. Safari counts a wrapped placeholder in scrollHeight.
    el.style.height = text ? Math.min(el.scrollHeight, 200) + 'px' : '';
  }, [text]);
  // The phone ＋ menu closes when you tap anywhere else or press Escape.
  const moreMenu = useRef(null);
  const moreBtn = useRef(null);
  useEffect(() => {
    if (panel !== 'more') return;
    const away = (e) => !moreMenu.current?.contains(e.target) && !moreBtn.current?.contains(e.target) && setPanel(null);
    const esc = (e) => e.key === 'Escape' && setPanel(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [panel]);

  const subteamMembers = (s) => roster.filter((n) => people?.infoOf(n)?.subteams?.includes(s));
  // Sending right now (set at once, before React redraws, so a fast double tap
  // can't run a command twice), and the key for the command being sent.
  const busy = useRef(false);
  const cmdKey = useRef({ text: '', key: newKey() });

  const options = useMemo(() => {
    if (!suggest) return [];
    const q = suggest.query.toLowerCase();
    if (suggest.kind === '/')
      return matchCommands(q, api.team().commandCfg).map((c) => ({ type: 'cmd', key: c.name, insert: `/${c.name}`, c }));
    // After "/request ": channel, pet, style, and people (to ask for coins).
    if (suggest.kind === 'ask')
      return askOptions(q, {
        roster: isDm && members ? members : roster,
        me: actor.name,
        isOn: feat,
        groupCount: isDm ? null : (s) => subteamMembers(s).filter((n) => n !== actor.name).length,
      });
    if (suggest.kind === 'loan')
      return loanOptions(q, { roster: isDm && members ? members : roster, me: actor.name, owner: !!api.team().loans?.owner });
    if (suggest.kind === '@') {
      // After a command: groups where it takes them (/give @Programming 10,
      // and @everyone for anyone there), only people where it doesn't.
      const cmd = !editing && text.startsWith('/') ? parseCommand(text.split(/\s/)[0])?.cmd : null;
      const groupsOk = cmd ? !!groupKind(cmd.name) && !isDm : null;
      if (!feat('mentions') && !groupsOk) return [];
      const out = [];
      if (groupsOk ? 'everyone'.startsWith(q) : cmd === null && !isDm && isManager && feat('everyone') && 'everyone'.startsWith(q))
        out.push({ type: 'everyone', key: 'everyone', insert: '@everyone', cmd: !!groupsOk });
      const matches = (n) =>
        n
          .toLowerCase()
          .split(' ')
          .some((w) => w.startsWith(q)) || n.toLowerCase().startsWith(q);
      const roles =
        isDm || groupsOk === false
          ? []
          : SUBTEAMS.filter(matches).map((s) => ({
              type: 'role',
              key: `r-${s}`,
              insert: `@${s}`,
              name: s,
              // After a command, the people it reaches (not you).
              count: subteamMembers(s).filter((n) => n !== actor.name).length,
              cmd: !!groupsOk,
            }));
      // Not yourself; in a DM, only the people in it. A display name matches
      // too (3.12), but what goes in is always the real name.
      const names = (isDm && members ? members : roster).filter((n) => n !== actor.name && (matches(n) || nameMatches(q, '', people?.displayOf?.(n))));
      const ppl = names.map((n) => ({ type: 'person', key: `p-${n}`, insert: `@${n}`, name: n }));
      // With nothing typed yet, people come first so subteams don't crowd them out.
      return [...out, ...(q ? [...roles, ...ppl] : [...ppl.slice(0, 5), ...roles])].slice(0, 8);
    }
    if (suggest.kind === '#')
      return tasks
        .filter((t) => (t.title || '').toLowerCase().includes(q))
        .slice(0, 6)
        .map((t) => ({ type: 'task', key: t.id, insert: `#${t.title}`, task: t }));
    // :emoji: (team emoji first)
    const team = teamEmoji.filter((e) => e.name.startsWith(q)).map((e) => ({ type: 'team', key: `t-${e.name}`, insert: `:${e.name}:`, e }));
    const std = searchEmoji(q, 8).map((e) => ({ type: 'emoji', key: e.char, insert: e.char, char: e.char, code: e.code }));
    return [...team, ...std].slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggest, roster, members, tasks, teamEmoji, isManager, isDm, emojiReady, text.split(/\s/)[0], people]);

  const onChange = (e) => {
    const value = e.target.value;
    setText(value);
    onTyping?.();
    const caret = e.target.selectionStart;
    const before = value.slice(0, caret);
    // "/" at the very start: the command menu.
    const slash = !editing && /^\/([a-z0-9]{0,20})$/i.exec(before);
    if (slash) {
      setSuggest({ kind: '/', query: slash[1], start: 0, end: caret });
      setActive(0);
      return;
    }
    const ask = !editing && /^\/request\s+(@?[^\s@]{0,30})$/i.exec(before);
    if (ask) {
      setSuggest({ kind: 'ask', query: ask[1], start: caret - ask[1].length, end: caret });
      setActive(0);
      return;
    }
    // After "/loan ": bank, pay, and people (loanCommand.js).
    const loan = !editing && /^\/loan\s+(@?[^\s@]{0,30})$/i.exec(before);
    if (loan) {
      setSuggest({ kind: 'loan', query: loan[1], start: caret - loan[1].length, end: caret });
      setActive(0);
      return;
    }
    const m = /(^|\s)([@#])([^\s@#]{0,30})$/.exec(before) || /(^|\s)(:)([a-z0-9_+-]{2,30})$/i.exec(before);
    if (m?.[2] === ':' && !emojiList()) loadEmoji().then(() => setEmojiReady(true));
    setSuggest(m ? { kind: m[2], query: m[3], start: caret - m[3].length - 1, end: caret } : null);
    setActive(0);
  };

  const insertAt = (start, end, insert) => {
    const next = text.slice(0, start) + insert + text.slice(end);
    setText(next);
    caretAfterUpdate.current = [start + insert.length, start + insert.length];
  };

  const pick = (opt) => {
    insertAt(suggest.start, suggest.end, `${opt.insert} `);
    if (opt.type === 'task') setTaskIds((ids) => [...new Set([...ids, opt.task.id])]);
    if (opt.type === 'emoji' || opt.type === 'team') rememberEmoji(opt.insert);
    setSuggest(null);
  };

  const format = ([how, before, after]) => {
    const el = box.current;
    const [s, e] = el ? [el.selectionStart, el.selectionEnd] : [text.length, text.length];
    const r = how === 'wrap' ? wrapSelection(text, s, e, before, after) : prefixLines(text, s, e, before);
    setText(r.text);
    caretAfterUpdate.current = [r.start, r.end];
  };

  const insertEmoji = (emoji) => {
    const el = box.current;
    const [s, e] = el ? [el.selectionStart, el.selectionEnd] : [text.length, text.length];
    insertAt(s, e, emoji);
    setPanel(null);
  };

  const reset = () => {
    // After editing a message, your unsent draft comes back.
    setText(editing ? getDraft(conv) : '');
    setTaskIds([]);
    setPhoto(null);
    setSuggest(null);
    onDone();
  };

  // Cancelling a reply only drops the reply; what you typed stays.
  const cancel = () => (editing ? reset() : onDone());

  const replyInfo = () =>
    replyTo ? { id: replyTo.id, by: replyTo.by, text: (replyTo.text || '').slice(0, 120), what: whatIs(replyTo) } : null;

  // GIFs and polls go out as their own message (keeping any reply).
  const sendExtra = async (extra) => {
    setPanel(null);
    setSending(true);
    try {
      await api.sendMessage(conv, { text: '', mentions: [], taskIds: [], replyTo: replyInfo(), ...extra });
      if (replyTo) onDone();
    } finally {
      setSending(false);
    }
  };
  const uploadGif = async (file) => {
    if (file.type !== 'image/gif')
      return alertDialog({ title: 'That file isn’t a GIF.', body: 'Pick a .gif file, or send it as a photo or file.' });
    if (file.size > 8e6) return alertDialog({ title: 'That GIF is too big.', body: 'GIFs can be up to 8 MB.' });
    setPanel(null);
    setSending(true);
    try {
      const img = await createImageBitmap(file).catch(() => null);
      const stored = await api.uploadChatGif(conv, file);
      if (stored) await sendExtra({ gif: { source: 'upload', ...stored, width: img?.width || 0, height: img?.height || 0 } });
    } finally {
      setSending(false);
    }
  };
  // Any file up to 25 MB goes out as its own message (videos play in chat).
  const sendFile = async (f) => {
    if (f.size > 25e6) return alertDialog({ title: 'That file is too big.', body: 'Files can be up to 25 MB.' });
    setPanel(null);
    setUpload({ name: f.name, progress: 0 });
    try {
      const stored = await api.uploadChatFile(conv, f, (p) => setUpload({ name: f.name, progress: p }));
      if (stored) await api.sendMessage(conv, { text: text.trim(), mentions: [], taskIds: [], replyTo: replyInfo(), files: [stored] });
      if (stored && text.trim()) setText('');
      if (replyTo) onDone();
    } finally {
      setUpload(null);
    }
  };
  const addPhoto = async (f) => {
    const prepared = await preparePhoto(f);
    setPhoto({ file: prepared, preview: URL.createObjectURL(prepared.thumb) });
  };

  // Trotbot's side of a command (see commands.js).
  // where: the conversation it runs in (the Arcade's coin commands run in #arcade).
  const runSlash = async (parsed, body, where = conv) => {
    if (busy.current) return null;
    busy.current = true;
    setSending(true);
    if (cmdKey.current.text !== body) cmdKey.current = { text: body, key: newKey() };
    try {
      const team = api.team();
      const result = await runCommand(parsed, {
        actor,
        roster,
        // Anyone's coin rules (controls.js): the ceiling a gift or ask checks.
        rulesFor: controlsNow.rulesFor,
        ...team,
        conv: where,
        tasks,
        subteam: team.subteamOf(where),
        createTask: api.create,
        ping: api.ping,
        whois: api.whois,
        countdown: api.countdown,
        setAfk: (reason) => api.saveProfile(actor.name, { afk: { reason, since: Date.now() } }),
        addReminder: (at, what) => api.addReminder({ at, text: what, conv }),
        play: (game, args) => api.play({ action: 'run', game, args, conv: where, replyTo: where === conv ? replyInfo() : null }),
        wallet: api.wallet,
        everyoneCoins: api.everyoneCoins,
        richest: api.richest,
        gift: api.gift,
        // /request (requestCommand.js): Controls switches, a feature request, coins.
        isOn: feat,
        addIdea: api.addIdea,
        coinRequest: (req) => api.coinRequest({ ...req, conv: where, replyTo: replyInfo() }),
        // Groups (src/groups.js): who's in a subteam, and who may ping whom.
        giftGroup: api.giftGroup,
        isDm,
        isManager,
        mentionsOn: feat('mentions'),
        everyoneOn: feat('everyone'),
        key: cmdKey.current.key,
      });
      if (result.post || result.done) cmdKey.current = { text: '', key: newKey() };
      if (result.post) {
        const post = { mentions: [], taskIds: [], replyTo: replyInfo(), roles: [], everyone: false, ...result.post };
        // Mentions switched off (Controls): the card still goes, without pings.
        if (!feat('mentions')) Object.assign(post, { mentions: [], roles: [], everyone: false });
        await api.sendMessage(conv, post);
        reset();
      } else if (result.note) {
        onNote(result.note);
        reset();
      } else if (result.done) {
        reset();
      } else if (result.games) {
        reset();
        openGames(result.games);
      } else if (result.game) {
        reset();
        openGame(result.game);
      } else if (result.ask) {
        // /request with a form to fill in (RequestForms.jsx, opened by Workspace).
        reset();
        api.openAsk({ ...result.ask, conv });
      } else if (result.loan) {
        // /loan: the coins screen on Loans, the form filled in (loanCommand.js).
        reset();
        team.openLoan(result.loan);
      } else if (result.standup) {
        setText('');
        setSuggest(null);
        setPanel('standup');
      } else if (result.poll !== undefined) {
        setText('');
        setSuggest(null);
        setPollQuestion(result.poll);
        setPanel('poll');
      }
      return result;
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  // Coins and games only in #arcade (3.2): the command doesn't send here. It
  // moves to #arcade's draft, ready to send there.
  const [nudge, setNudge] = useState(0);
  const goArcade = () => {
    const body = text.trim();
    setDraft('arcade', body);
    setDraft(conv, '');
    setText('');
    setSuggest(null);
    if (replyTo) onDone();
    onGoArcade?.();
  };

  const send = async () => {
    const body = text.trim();
    if ((!body && !photo) || sending) return;
    const parsed = !editing && !photo && parseCommand(body);
    // The Arcade: a game opens its start sheet (nothing is posted), a coin
    // command runs in #arcade and the Arcade shows the result.
    const toArc = parsed && onArcade ? arcadeCommand(parsed.cmd.name, parsed.args, roster) : null;
    if (toArc?.route || toArc?.sheet) {
      reset();
      if (replyTo) onDone();
      return onArcade(toArc.route || { tab: 'home', sheet: toArc.sheet });
    }
    if (toArc?.economy) {
      const r = await runSlash(parsed, body, 'arcade');
      if (r?.done) onArcade({ ran: toArc.economy, id: r.id || '' });
      return;
    }
    if (parsed && arcadeNote(parsed, conv, roster)) return setNudge((n) => n + 1);
    if (parsed) return runSlash(parsed, body);
    // @Subteam pings that subteam; @everyone (team management only) pings everyone.
    const everyone = !isDm && isManager && feat('everyone') && /@everyone(?![\w])/.test(body);
    const roles = isDm || !feat('mentions') ? [] : SUBTEAMS.filter((s) => body.includes(`@${s}`));
    const named = feat('mentions') ? roster.filter((n) => body.includes(`@${n}`)) : [];
    const mentions = [...new Set([...named, ...roles.flatMap(subteamMembers), ...(everyone ? roster : [])])].filter(
      (n) => n !== actor.name,
    );
    const linked = taskIds.filter((id) => tasks.some((t) => t.id === id && body.includes(`#${t.title}`)));
    // A photo can't wait offline (the upload needs the server); text can. Both stay in the box.
    if (photo && !editing && offline)
      return onNote({ title: NEEDS_CONNECTION, body: 'Photos send once you’re back online. Your photo and message stay here until then.' });
    setSending(true);
    try {
      if (editing) {
        const saved = await api.editMessage(conv, editing.id, { text: body, mentions, taskIds: linked, roles, everyone });
        // Refused: the edit stays in the box (the error already showed).
        if (saved === false) return;
      } else {
        const sent = await api.sendMessage(conv, { text: body, mentions, taskIds: linked, replyTo: replyInfo(), roles, everyone }, photo?.file);
        if (sent === false) return;
        // AFK: you're back once you talk; and anyone you @ who's away gets mentioned.
        if (people?.profileOf(actor.name)?.afk) {
          api.saveProfile(actor.name, { afk: null });
          onNote({ title: 'Welcome back', body: 'I removed your AFK.' });
        }
        for (const n of named) {
          const afk = n !== actor.name && people?.profileOf(n)?.afk;
          if (afk)
            onNote({
              title: `${n.split(' ')[0]} is AFK: ${afk.reason}`,
              body: `Since ${relTime(afk.since)}. They’ll see it when they’re back.`,
            });
        }
      }
      reset();
    } finally {
      setSending(false);
    }
  };

  const cmdHint = !editing && text.startsWith('/') ? parseCommand(text.split(/\s/)[0])?.cmd : null;
  const typedCmd = cmdHint ? parseCommand(text) : null;
  const arcadeTakes = !!(onArcade && typedCmd && arcadeCommand(typedCmd.cmd.name, typedCmd.args, roster));
  const toArcade = cmdHint && conv !== 'arcade' && !arcadeTakes ? arcadeNote(typedCmd, conv, roster) : null;

  return (
    <div className={`composer${v4 ? ` composer4${text.trim() || photo || editing ? ' has-text' : ''}` : ''}`}>
      {(replyTo || editing) && (
        <div className="composer-context">
          {editing ? (
            <span>Editing your message</span>
          ) : (
            <span>
              <Icon name="reply" size={15} className="reply-ic" /> Replying to <b>{replyTo.by.split(' ')[0]}</b>: {replyTo.text?.slice(0, 80) || whatIs(replyTo)}
            </span>
          )}
          <button className="icon-btn small" onClick={cancel} aria-label={editing ? 'Cancel editing' : 'Cancel reply'}>
            <CloseIcon />
          </button>
        </div>
      )}
      {photo && (
        <div className="composer-photo">
          <img src={photo.preview} alt="" />
          <button className="icon-btn small" onClick={() => setPhoto(null)} aria-label="Remove photo">
            <CloseIcon />
          </button>
          {offline && <span className="composer-photo-wait">{NEEDS_CONNECTION}</span>}
        </div>
      )}
      {panel === 'gif' && <GifPicker onPick={(gif) => sendExtra({ gif })} onUpload={uploadGif} onClose={() => setPanel(null)} />}
      {panel === 'emoji' && (
        <EmojiPicker
          onPick={insertEmoji}
          onClose={() => setPanel(null)}
          teamEmoji={teamEmoji}
          canManage={isManager}
          onManage={() => {
            setPanel(null);
            onManageEmoji();
          }}
          className="composer-emoji"
        />
      )}
      {panel === 'sticker' && (
        <StickerPicker
          stickers={stickers}
          onPick={(st) => sendExtra({ sticker: { id: st.id, name: st.name, url: st.url } })}
          onClose={() => setPanel(null)}
          canManage={isManager}
          onManage={() => {
            setPanel(null);
            onManageStickers();
          }}
        />
      )}
      {upload && (
        <div className="upload-bar">
          Uploading {upload.name}… {Math.round(upload.progress * 100)}%
          <span className="upload-track">
            <span style={{ width: `${upload.progress * 100}%` }} />
          </span>
        </div>
      )}
      {panel === 'poll' && (
        <PollDialog
          initialQuestion={pollQuestion}
          roster={isDm && members?.length ? members : roster}
          canRequire={conv === 'announcements'}
          onCreate={(poll) => sendExtra({ poll, text: '', votes: {} })}
          onClose={() => {
            setPanel(null);
            setPollQuestion('');
          }}
        />
      )}
      {panel === 'standup' && (
        <StandupDialog
          onPost={(standup) =>
            sendExtra({
              text: '/standup',
              cmd: { name: 'standup', ...standup, day: new Date().toLocaleDateString(undefined, { weekday: 'long' }) },
            })
          }
          onClose={() => setPanel(null)}
        />
      )}
      {suggest && options.length > 0 && (
        <ul className={`suggest${suggest.kind === '/' || suggest.kind === 'ask' || suggest.kind === 'loan' ? ' suggest-cmds' : ''}`}>
          {options.map((o, i) => (
            <li key={o.key}>
              <button className={i === active ? 'active' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
                {o.type === 'cmd' && <CommandOption c={o.c} />}
                {o.type === 'askword' && (
                  <>
                    <code className="cmd-opt-name">{o.word}</code>
                    <span className="muted small cmd-opt-desc">{o.desc}</span>
                  </>
                )}
                {o.type === 'person' && (
                  <>
                    <Avatar name={o.name} size={22} showOnline /> <PlainName name={o.name} />
                  </>
                )}
                {o.type === 'everyone' && (
                  <>
                    <span className="suggest-icon">@</span> @everyone{' '}
                    <span className="muted small">{o.cmd ? 'everyone on the team' : 'notifies the whole team'}</span>
                  </>
                )}
                {o.type === 'role' && (
                  <>
                    <span className="suggest-icon" style={{ color: SUBTEAM_COLORS[o.name] }}>
                      ●
                    </span>{' '}
                    @{o.name}{' '}
                    <span className="muted small">
                      {o.cmd ? o.count : subteamMembers(o.name).length}{' '}
                      {(o.cmd ? o.count : subteamMembers(o.name).length) === 1 ? 'person' : 'people'}
                    </span>
                  </>
                )}
                {o.type === 'task' && (
                  <>
                    <StatusDot status={o.task.status} /> {o.task.title}
                  </>
                )}
                {o.type === 'team' && (
                  <>
                    <img className="custom-emoji" src={o.e.url} alt="" /> :{o.e.name}:
                  </>
                )}
                {o.type === 'emoji' && (
                  <>
                    <span className="suggest-icon">{o.char}</span> :{o.code}:
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {toArcade && (
        <div key={nudge} className={`arcade-redirect${nudge ? ' nudge' : ''}`} role="status">
          <span className="arcade-redirect-ic" aria-hidden="true">
            🕹️
          </span>
          <b className="grow">{onArcade ? 'Coins are in the Arcade’s Lounge' : toArcade.title}</b>
          <button className="btn primary" onMouseDown={(e) => e.preventDefault()} onClick={goArcade}>
            {onArcade ? 'Go to the Lounge' : 'Go to #arcade'}
          </button>
        </div>
      )}
      {!suggest && cmdHint && !toArcade && (
        <div className="cmd-hint">
          <code>/{cmdHint.name}</code>
          {cmdHint.args && <span className="cmd-opt-args">{cmdHint.args}</span>}
          <span className="muted small">{cmdHint.desc}</span>
        </div>
      )}
      {formatBar && feat('formatting') && (
        <div className="format-bar" role="toolbar" aria-label="Formatting">
          {FORMATS.map(([lab, title, how]) => (
            <button
              key={title}
              title={title}
              aria-label={title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => format(how)}
              className={`fmt-${lab.length > 2 ? 'word' : lab}`}
            >
              {lab}
            </button>
          ))}
        </div>
      )}
      <div className="composer-row">
        {!editing && (
          <>
            {/* Phones: one ＋ button with a menu; wider screens show the buttons. */}
            <button
              ref={moreBtn}
              className={`icon-btn${v4 ? ' c4-plus' : ' show-phone'}`}
              onClick={() => setPanel(panel === 'more' ? null : 'more')}
              aria-label="Add"
              title="Add"
            >
              <PlusIcon size={20} />
            </button>
            {panel === 'more' && (
              <div className="composer-more" ref={moreMenu}>
                {feat('photos') && (
                  <button onClick={() => (setPanel(null), fileInput.current?.click())}>
                    <Icon name="camera" /> Photo
                  </button>
                )}
                {feat('gifs') && (
                  <button onClick={() => setPanel('gif')}>
                    <Icon name="gif" /> GIF
                  </button>
                )}
                {feat('polls') && (
                  <button onClick={() => setPanel('poll')}>
                    <Icon name="poll" /> Poll
                  </button>
                )}
                {feat('files') && (
                  <button onClick={() => (setPanel(null), anyFileInput.current?.click())}>
                    <Icon name="clip" /> File or video
                  </button>
                )}
                {feat('stickers') && (
                  <button onClick={() => setPanel('sticker')}>
                    <Icon name="sticker" /> Sticker
                  </button>
                )}
                <button onClick={() => setPanel('emoji')}>
                  <Icon name="smile" /> Emoji
                </button>
                {v4 && feat('formatting') && (
                  <button onClick={() => (setPanel(null), setFormatBar(!formatBar))}>
                    <span className="aa">Aa</span> {formatBar ? 'Hide text formatting' : 'Text formatting'}
                  </button>
                )}
              </div>
            )}
            {!v4 && feat('photos') && (
              <button
                className="icon-btn hide-phone"
                onClick={() => fileInput.current?.click()}
                aria-label="Add a photo"
                title="Add a photo"
              >
                <Icon name="camera" />
              </button>
            )}
            {!v4 && feat('gifs') && (
              <button
                className="icon-btn gif-btn hide-phone"
                onClick={() => setPanel(panel === 'gif' ? null : 'gif')}
                aria-label="Add a GIF"
                title="GIFs"
              >
                GIF
              </button>
            )}
            {!v4 && feat('polls') && (
              <button className="icon-btn hide-phone" onClick={() => setPanel('poll')} aria-label="Make a poll" title="Poll">
                <Icon name="poll" />
              </button>
            )}
            {!v4 && feat('files') && (
              <button
                className="icon-btn hide-phone"
                onClick={() => anyFileInput.current?.click()}
                aria-label="Attach a file"
                title="File or video (25 MB)"
              >
                <Icon name="clip" />
              </button>
            )}
            {!v4 && feat('stickers') && (
              <button
                className="icon-btn hide-phone"
                onClick={() => setPanel(panel === 'sticker' ? null : 'sticker')}
                aria-label="Stickers"
                title="Stickers"
              >
                <Icon name="sticker" />
              </button>
            )}
            <input
              ref={anyFileInput}
              type="file"
              hidden
              onChange={(e) => {
                const f = e.target.files[0];
                e.target.value = '';
                if (f) sendFile(f);
              }}
            />
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files[0];
                e.target.value = '';
                if (f) addPhoto(f);
              }}
            />
          </>
        )}
        <textarea
          ref={box}
          rows={1}
          enterKeyHint="send"
          value={text}
          onChange={onChange}
          onPaste={(e) => {
            const f = e.clipboardData?.files?.[0];
            if (!f || editing) return;
            const how = f.type === 'image/gif' ? 'gifs' : /^image\/(jpeg|png|webp|heic)/.test(f.type) ? 'photos' : 'files';
            if (!feat(how)) return;
            e.preventDefault();
            if (how === 'gifs') uploadGif(f);
            else if (how === 'photos') addPhoto(f);
            else sendFile(f);
          }}
          onKeyDown={(e) => {
            // A keyboard still putting a word together (Japanese, Chinese…)
            // uses Return and the arrows itself: Return confirms the word.
            if (e.nativeEvent.isComposing) return;
            if (suggest && options.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
                return;
              }
              const typedWord = suggest.kind === 'loan' && options.some((o) => o.type === 'askword' && o.word === suggest.query.toLowerCase());
              if (e.key === 'Enter' && (((suggest.kind === 'ask' || suggest.kind === 'loan') && !suggest.query) || typedWord)) {
                // "/request " + Return: nothing picked yet, so it's the picker
                // ("/loan " opens Loans; "/loan pay" is already a whole word).
                e.preventDefault();
                setSuggest(null);
                send();
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                const opt = options[active] || options[0];
                // "/ping" + Enter: it's complete and needs nothing more, so send it.
                // The same for one that works on its own (/balance is yours).
                if (e.key === 'Enter' && opt.type === 'cmd' && opt.c.name === suggest.query.toLowerCase() && (!opt.c.args || opt.c.bare)) {
                  setSuggest(null);
                  send();
                } else pick(opt);
                return;
              }
            }
            const mod = e.metaKey || e.ctrlKey;
            if (mod && feat('formatting') && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
              e.preventDefault();
              format(['wrap', { b: '**', i: '*', u: '__' }[e.key.toLowerCase()]]);
            } else if (e.key === 'Enter' && !e.shiftKey) {
              // Return sends; Shift+Return makes a new line.
              e.preventDefault();
              send();
            } else if (e.key === 'Escape') {
              if (suggest) setSuggest(null);
              else if (editing || replyTo) cancel();
            }
          }}
          placeholder={`Message ${label}`}
          title="/ for commands, @ to mention, # to link a task, : for emoji"
        />
        {!v4 && feat('formatting') && (
          <button
            className={`icon-btn${formatBar ? ' on' : ''}`}
            onClick={() => setFormatBar(!formatBar)}
            aria-label="Text formatting"
            title="Text formatting"
          >
            <span className="aa">Aa</span>
          </button>
        )}
        <button
          className="icon-btn hide-phone"
          onClick={() => setPanel(panel === 'emoji' ? null : 'emoji')}
          aria-label="Emoji"
          title="Emoji"
        >
          <Icon name="smile" />
        </button>
        {v4 && !editing && feat('photos') && (
          <button className="icon-btn c4-camera" onClick={() => fileInput.current?.click()} aria-label="Add a photo" title="Add a photo">
            <Icon name="camera" />
          </button>
        )}
        <button className={`btn primary${v4 ? ' c4-send' : ''}`} onClick={send} disabled={sending || (!text.trim() && !photo) || !!toArcade}>
          {editing ? 'Save' : sending ? '…' : 'Send'}
        </button>
      </div>
    </div>
  );
}

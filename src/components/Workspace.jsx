import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CHANNELS,
  ROBOT_TAB_PEOPLE,
  STATUSES,
  SUBTEAMS,
  PRIORITIES,
  REQUESTS_TO,
  TEAM_NAME,
  TEAM_STARTED,
  PASSWORD_MIN,
} from '../config.js';
import { ONLINE_MS, TYPING_MS, activeStatus, buildPeopleInfo, buildProfiles, hasAnswered, renameMessage, sentByMe } from '../people.js';
import { NAME_STYLE, cleanNameStyle, displayMap, nameParts, shownName } from '../../functions/shared/displayNames.js';
import { PALETTES, presetTheme } from '../nitro.js';
import { daysBetween, mondayOf, parseDay, todayISO } from '../milestones.js';
import { runFromTimer } from '../matchTimer.js';
import { newTaskDefaults, personId } from '../data/diff.js';
import { mapChange } from '../data/merge.js';
import { preparePhoto, useEscape, useLocalStorage, useMedia, isTouch } from '../util.js';
import { ANIM_AREAS, animLevel, applyAnim, celebrate, animOn, pickAnim } from '../motion.js';
import { Avatar, CloseIcon, Overlay, PeopleContext } from './common.jsx';
import { lazyPage } from './lazyPage.jsx';
import { heldBack } from '../leaveGuard.js';
import { useHeard, useSure } from '../data/heard.js';
import { CantReach } from './Waiting.jsx';
import { forgetLoading, noteLoading, useSplashReady } from '../splash.js';
import { ProfileCard, ProfileEditor } from './People.jsx';
import ProfilePage from './ProfilePage.jsx';
import { KudosDialog } from './Kudos.jsx';
import TabsEditor from './TabsEditor.jsx';
import TableView from './TableView.jsx';
import BoardView from './BoardView.jsx';
import TaskPanel from './TaskPanel.jsx';
import NewTaskDialog from './NewTaskDialog.jsx';
import { MineList, QuickAdd, TaskKitContext, TeamList, WeekPlanCard, useCircle } from './TaskList.jsx';
import { mondayOf as weekMonday, planDue, suggestMilestone } from '../../functions/shared/tasks.js';
import { v4Message } from '../../functions/shared/v4.js';
import { feedbackFields, feedbackWords } from '../../functions/shared/feedback.js';
import { coinPillOn, tasksTabs } from '../v4ui.js';
import { countsAsUnread } from '../../functions/shared/chatList.js';
import MilestonesView from './MilestonesView.jsx';
import TeamView from './TeamView.jsx';
import PartsView from './PartsView.jsx';
import WishlistView from './WishlistView.jsx';
import ChecklistsView from './ChecklistsView.jsx';
import ResourcesView from './ResourcesView.jsx';
import CatParty from './CatParty.jsx';
import TrashDialog from './TrashDialog.jsx';
import RunsView from './RunsView.jsx';
import ChatView from './ChatView.jsx';
import { ChatHomePage } from './chat/ChatHome.jsx';
import NotificationsPage from './chat/NotificationsPage.jsx';
import Sidebar from './shell/Sidebar.jsx';
import { DemoOfflineSwitch, OfflineTag, PageTitle } from './shell/ConnectionPill.jsx';
import { isOnline, noteFor } from '../connection.js';
import Today from './shell/Today.jsx';
import { Icon } from './shell/icons.jsx';
// The 3D viewer pulls in three.js, so it loads only when the Robot tab opens.
import { loadEmoji } from './chat/emoji.js';
const loadRobotView = () => import('./RobotView.jsx');
const RobotView = lazyPage(loadRobotView);
// 4.0's Robot page. Its 3D part (viewer.js, three.js) is one more piece, which the page asks for itself.
const loadRobot2 = () => import('./robot/Robot2.jsx');
const Robot2 = lazyPage(loadRobot2);
// The learning games load when Learn opens.
const LearnView = lazyPage(() => import('./learn/Learn.jsx'));
// Scouting loads when the Scout page opens.
const loadScout = () => import('./scout/Scout.jsx');
const ScoutView = lazyPage(loadScout);
// 4.0's FTC tools: judge interview practice, the outreach log, the match timer.
// A page whose code loads when it opens, and a way to fetch that code early.
// Once it's in, the page draws at once (no Loading… flash).
function early(load) {
  let mod = null;
  let coming = null;
  const get = () => {
    if (!coming)
      coming = load().then(
        (m) => (mod = m),
        (err) => {
          coming = null;
          throw err;
        },
      );
    return coming;
  };
  // Not fetched yet: lazyPage waits for it, and says so if it won't come.
  const Page = lazyPage(get);
  return [
    function Early(props) {
      // Decided once, when it opens: the code arriving mustn't start the page over.
      const [Now] = useState(() => mod?.default || Page);
      return <Now {...props} />;
    },
    get,
  ];
}
const [JudgingView, loadJudging] = early(() => import('./Judging.jsx'));
const [OutreachView, loadOutreach] = early(() => import('./Outreach.jsx'));
// The What's new tour fetches these before it gets there (Tour.jsx
// prefetch), so the stop doesn't wait on the download.
const TOUR_PREFETCH = { judging: loadJudging, outreach: loadOutreach, scout: loadScout };
// Winter's world (4.0). If it won't load (offline before it ever did), the page is just itself.
const WinterDeco = lazy(() => import('./winter/WinterDeco.jsx').catch(() => ({ default: () => null })));
const MatchTimer = lazyPage(() => import('./MatchTimer.jsx'), { over: true });
import { DailyContext } from './learn/DailyCard.jsx';
import { HelpDialog, WelcomeCard } from './Help.jsx';
import { VersionLogDialog, WhatsNew } from './VersionLog.jsx';
import Tour from '../tour/Tour.jsx';
import TourWelcome from '../tour/TourWelcome.jsx';
import PageTip from '../tour/PageTip.jsx';
import { chaptersOf, cleanTour, startSteps, tipsFor } from '../tour/chapters.js';
import { HelloCard, LocateCard, NotifyCard } from './FirstOpen.jsx';
import { FLOW_KEY, LOC_LATER_KEY, flowDue, flowOver, flowPlan, flowReady, inFlow, locLater, locQuiet, markDone, stepOf, withAccount } from '../firstOpen.js';
import { maySaveReads, usedHere } from '../seen.js';
import { useSeen } from '../useSeen.js';
import { useAppTime } from '../appTime.js';
import { afterMove, problem, toToast } from '../toast.js';
import { useTopDim } from '../topDim.js';
import { answeredWith, opened } from '../myLook.js';
import { useLookSync, useMyLook } from '../useMyLook.js';
import { latestTour, parseView, shortVersion, tourSteps, tourVersion } from '../tour/steps.js';
import { closeGames, onOpenGames, openGames } from './chat/GamesPicker.jsx';
import ArcadePage from './arcade/ArcadePage.jsx';
import { onArcadeGo } from './arcade/arcadeNav.js';
import { CityNavContext, cityTrips, tripTo } from '../cityNav.js';
import LabLogPage from './lablog/LabLogPage.jsx';
import { useWrapped } from './wrapped/WrappedHub.jsx';
import { useFilm } from '../film/useFilm.jsx';
import { useNewYear } from '../newyear/useNewYear.jsx';
import WrappedAdmin, { WrappedAdminPage } from './wrapped/WrappedAdmin.jsx';
import { wrappedSeason } from '../../functions/shared/wrapped.js';
import { commentData, entryMsgId, isComment, labRoute, logIsBy } from '../../functions/shared/labPage.js';
import { GAME_BY_ID, arcadeRoute, gameLimitLeft, loungeShows, splitWaiting, waitingOn } from '../../functions/shared/arcadeHome.js';
import { withOldCooldowns } from '../../functions/shared/casino.js';
import { isDemo } from '../data/store.js';
import { RequestsDialog } from './Requests.jsx';
import { ChannelRequestsDialog, RequestChannelDialog } from './ChannelRequests.jsx';
import { BottomNav, MoreSheet, Sheet } from './PhoneChrome.jsx';
import ShiftsView, { ShiftButton } from './Shifts.jsx';
import { CheckinGate, PollGate, answerOf } from './Checkin.jsx';
import Toast from './Toast.jsx';
import { answeredAll, openSlots } from '../../functions/shared/checkin.js';
import { endFor, timesOver } from '../../functions/shared/autoshift.js';
import { LabCheckLine, LocationAsk, locationPermission, readLocation } from './LabCheck.jsx';
import ThemeStudio, { AppBackdrop, CUSTOM_DEFAULT, applyThemeVars, themeFromProfile } from './ThemeStudio.jsx';
import { CHANGELOG, VERSION } from '../changelog.js';
import { isNewer, newSince, seenFor, setHas4, visibleLog } from '../versionGate.js';
import { draftsFor, restoreDraft, setDraft } from '../drafts.js';
import { personalKey } from '../personalKeys.js';
import Inbox from './Inbox.jsx';
import {
  AdActionDialog,
  AdBanner,
  AdsProvider,
  AdsSettings,
  useLatestAds,
  CouponDialog,
  FullScreenAd,
  TakeoverSplash,
  TakeoverStrip,
  takeoverStyle,
  PageAds,
  RemoveAdsDialog,
  SubmitAdDialog,
  useAdsEngine,
} from './Ads.jsx';
import CoinTools from './CoinTools.jsx';
import CommandsPage from './CommandsPage.jsx';
import GameHost from './games/GameHost.jsx';
import { ShutdownPage, shutdownUnread } from './Shutdown.jsx';
import ControlsPage from './ControlsPage.jsx';
import HiddenCoin from './HiddenCoin.jsx';
import { PreviewBar } from './Preview.jsx';
import { ControlsContext, commandCfgFor, makeControls, profileView, useV4 } from '../controls.js';
import { CoinsDialog, Coins } from './Coins.jsx';
import CoinPill from './CoinPill.jsx';
import { PetRequestContext } from './PetRequest.jsx';
import { DisputesDialog } from './Disputes.jsx';
import MarketView from './Market.jsx';
import { MarketContext, useMarketData } from '../market.js';
import { playLine } from '../../functions/shared/market.js';
import { LabLogContext, LabLogDialog, LabPayoff } from './LabLog.jsx';
import { LabCatchUp, LabToast, QuickLogDialog, sameLabel } from './QuickLog.jsx';
import { CheckinTodayCard, LabLogCard } from './NeedsNow.jsx';
import { usualAnswer, usualFor } from '../../functions/shared/checkin.js';
import { JackpotContext, JackpotStrip, LotteryContext } from './chat/Casino.jsx';
import { jackpotDay } from '../../functions/shared/jackpot.js';
import { addLocalTouch, dayOf, hoursOn, localTouches, logFields, logId, logsSince, missingLogDay, owedDays, payoffLines, previousLog, sameAsLast, touchedOn } from '../labLog.js';
import { OrderTracker, OrdersDialog, orderActive } from './AdOrders.jsx';
import { setServerSkew } from '../serverTime.js';
import { reveals, useShownWallet } from './chat/useReveals.js';
import { AdBlockWall, GameDialog, PrizeWheel, VideoAd } from './AdGames.jsx';
import { coinInput, coinSettings, wallet } from '../coins.js';
import { casinoOf, earnedOf } from '../coinStats.js';
import { ArcadeWeekStrip, CoinSeasonAdmin, NewSeasonCard } from './CoinSeason.jsx';
import { RESET_WORD } from '../../functions/shared/coinSeason.js';
import { LIMITS as WISH_LIMITS, WISH_STATUSES } from '../../functions/shared/wishlist.js';
import { buddyView, setBuddyLock } from '../buddy.js';
import { useCoinSync } from '../coinSync.js';
import { hoursOf, mergedMs } from '../../functions/shared/hours.js';
import { AWARD_CAPS, maxBet, teamDay, teamMidnight, teamWeek, weeklyBoard } from '../../functions/shared/coins.js';
import { GoalsCard, goalsToday } from './Goals.jsx';
import { withDelay } from '../../functions/shared/matches.js';
import { compDates, competitionList, countdownDay, daysUntil, nextCompetition } from '../competitions.js';
import CompetitionsDialog from './Competitions.jsx';
import { hasLabel, newBattery, putOnRobot, statusLabel as batteryStatusLabel, statusPatch } from '../batteries.js';
import { streaksOf } from '../../functions/shared/streaks.js';
import { inactiveSet, joinedByName, teamActivity } from '../../functions/shared/activity.js';
import { useSwitchUser } from './SwitchingUser.jsx';
import { LoanSettings, loanLines, switchLoans, useLoans } from './Loans.jsx';
import UsagePage from './UsagePage.jsx';
import { openLoanForm } from '../loanCommand.js';
import { RequestForms } from './RequestForms.jsx';
import { CoinFormatSetting } from './CoinNum.jsx';
import { coinStyled } from '../coinFormat.js';
import { checklistApi } from '../checklistApi.js';
import { onAskBattle } from '../battles.js';
import { BattleAsk } from './PetBattle.jsx';
import { XpPop } from './Pet.jsx';
import { setUndoSink, undoable } from '../undo.js';
import { useGateQueue } from '../gateQueue.js';
import { WinterContext, useWinterState } from '../winter.js';
import { LEVELS, LOOKS, activeLook, lookChoice, lookTheme, pickerDone, pickerDue, seasonYear } from '../../functions/shared/winter.js';
import SeasonScene from './winter/Scenes.jsx';
import Snowfall from './winter/Snowfall.jsx';
import Frost from './winter/Frost.jsx';
import LookPicker, { LookPreview } from './winter/LookPicker.jsx';
import { isOverdue, setTeamDays } from '../../functions/shared/school.js';

// Versions were renumbered once (2.0 became 1.9, 2.1 became 2.0, and so
// on). Move this device's "last seen" version along so What's new doesn't
// show again.
try {
  if (!localStorage.getItem('versions-renumbered')) {
    const seen = JSON.parse(localStorage.getItem('seen-version') || 'null');
    const m = /^2\.(\d+)$/.exec(seen || '');
    if (m) localStorage.setItem('seen-version', JSON.stringify(m[1] === '0' ? '1.9' : `2.${Number(m[1]) - 1}`));
    localStorage.setItem('versions-renumbered', '1');
  }
  // The first 2.46 (Member since) was folded into 2.45, and 2.46 is now
  // Edit tabs. Devices that saw the first one should still see the new one.
  if (!localStorage.getItem('v246-merged')) {
    if (localStorage.getItem('seen-version') === '"2.46"') localStorage.setItem('seen-version', '"2.45"');
    localStorage.setItem('v246-merged', '1');
  }
} catch {
  /* storage unavailable */
}

// Light / dark / automatic, plus the app color themes.
// A theme as a tiny picture of the app: its sidebar, a tinted page, and a
// button in its accent.
function ThemeTile({ label, on, onClick, t, edit }) {
  const deep = (c) => `color-mix(in srgb, ${c} 55%, #0b1020)`;
  const [s1, s2] = t.sidebar || [deep(t.colors[0]), deep(t.colors[t.colors.length - 1])];
  const page = t.tint
    ? `linear-gradient(160deg, ${t.colors.map((c) => `color-mix(in srgb, ${c} ${t.tint}%, var(--bg))`).join(', ')})`
    : 'var(--bg)';
  return (
    <button className={`theme-tile${on ? ' on' : ''}`} onClick={onClick} aria-pressed={on}>
      <span className="tt-pic" aria-hidden="true">
        <i className="tt-side" style={{ background: `linear-gradient(175deg, ${s1}, ${s2})` }} />
        <i className="tt-page" style={{ background: page }}>
          <i className="tt-line" />
          <i className="tt-line short" />
          <i className="tt-btn" style={{ background: t.accent }} />
        </i>
      </span>
      <span className="tt-label">
        {label}
        {edit && <span className="muted"> · Edit</span>}
      </span>
    </button>
  );
}

// Winter (4.0, in the season): the season's looks, each a tile with its
// header scene, and how much decoration.
function SeasonTile({ look, on, onClick }) {
  return (
    <button className={`theme-tile season-tile${on ? ' on' : ''}`} onClick={onClick} aria-pressed={on}>
      <span className="tt-pic st-pic" aria-hidden="true" style={{ background: `linear-gradient(180deg, ${look.art.sky[0]}, ${look.art.sky[1]} 70%, ${look.sidebar[0]} 70%)` }}>
        <SeasonScene look={look.id} />
      </span>
      <span className="tt-label">{look.label}</span>
    </button>
  );
}

function ThemeMenu({
  colorsOn = true,
  theme,
  setTheme,
  palette,
  setPalette,
  customColors,
  profileColors,
  onCustom,
  onClose,
  calm,
  setCalm,
  inline = false,
  season = null,
}) {
  useEffect(() => {
    const away = (e) => !e.target.closest('.theme-wrap') && onClose();
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  return (
    <div className={`theme-menu${inline ? ' inline' : ''}`} role="dialog" aria-label="Theme">
      <div className="segmented seg-tabs">
        {[
          ['light', 'Light'],
          ['dark', 'Dark'],
          ['system', 'Auto'],
        ].map(([id, label]) => (
          <button key={id} className={theme === id ? 'active' : ''} onClick={() => setTheme(id)}>
            {label}
          </button>
        ))}
      </div>
      {colorsOn && season && (
        <>
          <h4>Seasonal</h4>
          <div className="theme-tiles season-tiles">
            {LOOKS.map((l) => (
              <SeasonTile key={l.id} look={l} on={season.look === l.id} onClick={() => season.pickLook(l.id)} />
            ))}
          </div>
          {season.look && (
            <div className="season-level">
              <div className="segmented seg-tabs" role="radiogroup" aria-label="Decoration">
                {LEVELS.map((lv) => (
                  <button key={lv.id} role="radio" aria-checked={season.level === lv.id} className={season.level === lv.id ? 'active' : ''} onClick={() => season.pickLevel(lv.id)}>
                    {lv.label}
                  </button>
                ))}
              </div>
              <p className="muted tiny">{((lv) => (season.look === 'winter' && lv?.winter) || lv?.blurb)(LEVELS.find((lv) => lv.id === season.level))}.</p>
            </div>
          )}
        </>
      )}
      {colorsOn && (
        <>
          <h4>Color theme</h4>
          {/* A seasonal look has its own colors, so no theme shows as picked. */}
          {season?.look && (
            <p className="muted small theme-covered">
              {LOOKS.find((l) => l.id === season.look)?.label || 'The season’s look'} is covering your color theme. Pick one here to use it instead.
            </p>
          )}
          <div className="theme-tiles">
            {PALETTES.map((p) => (
              <ThemeTile key={p.id} label={p.label} on={!season?.look && palette === p.id} onClick={() => setPalette(p.id)} t={p} />
            ))}
            <ThemeTile
              label="My profile"
              on={!season?.look && palette === 'profile'}
              onClick={() => setPalette('profile')}
              t={{ accent: profileColors[0], colors: profileColors, tint: 22 }}
            />
            <ThemeTile label="Custom" on={!season?.look && palette === 'custom'} onClick={onCustom} t={{ accent: customColors[0], colors: customColors, tint: 22 }} edit />
          </div>
          {/* Shown only while the top keeps the color it opened with (statusBand.js, data-band-old). */}
          <p className="muted tiny band-note">The very top of the screen takes the new colors the next time you open the app.</p>
        </>
      )}
      <label className="calm-toggle">
        <input type="checkbox" checked={calm} onChange={(e) => setCalm(e.target.checked)} />
        <span>
          <b>Calm chat</b>
          <span className="muted tiny">
            Animated pictures, names, decorations, borders, and nameplates in chat move only on the message you hover or tap.
          </span>
        </span>
      </label>
    </div>
  );
}

// Light, dark, or automatic; the color theme; and Calm chat (from your menu).
// A password box with its name above it, so it's still there once you type.
function PasswordField({ label, hint, value, onChange, autoComplete = 'new-password', autoFocus = false }) {
  const id = useId();
  return (
    <div className="pw-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" type="password" autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} autoFocus={autoFocus} />
    </div>
  );
}

// Your password: the current one, then a new one twice.
function PasswordDialog({ account, onClose }) {
  useEscape(onClose);
  const [old, setOld] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const ready = old && pw.length >= PASSWORD_MIN && pw === again && !busy;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form
          className="dialog password-dialog"
          onClick={(e) => e.stopPropagation()}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ready) return;
            setBusy(true);
            const r = await account({ action: 'change', old, password: pw }).catch((x) => ({ error: x?.message || String(x) }));
            setBusy(false);
            setMsg(r?.ok ? { ok: true, text: 'Password changed.' } : { text: r?.error || 'That didn’t work.' });
          }}
        >
          <div className="panel-head">
            <h2>Change password</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {msg?.ok ? (
            <>
              <p>{msg.text}</p>
              <button type="button" className="btn primary" onClick={onClose}>
                Done
              </button>
            </>
          ) : (
            <>
              <PasswordField label="Current password" autoComplete="current-password" value={old} onChange={setOld} autoFocus={!isTouch} />
              <PasswordField label="New password" hint={`At least ${PASSWORD_MIN} characters`} value={pw} onChange={setPw} />
              <PasswordField label="New password again" value={again} onChange={setAgain} />
              {again && pw !== again && <p className="form-error">The two new passwords don’t match.</p>}
              {msg && <p className="form-error">{msg.text}</p>}
              <button className="btn primary" disabled={!ready}>
                {busy ? 'Saving…' : 'Change password'}
              </button>
            </>
          )}
        </form>
      </div>
    </Overlay>
  );
}

// Asher asked to reset your password: you have to answer before using the
// app (on every device you're signed in on). Yes means making a new password
// right here (your other devices sign out); No keeps it.
function ResetGate({ request, account }) {
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (accept) => {
    setBusy(true);
    setErr('');
    const r = await account({ action: 'answerReset', accept, password: pw }).catch((x) => ({ error: x?.message || String(x) }));
    if (r?.error) setErr(r.error);
    setBusy(false);
  };
  const ready = pw.length >= PASSWORD_MIN && pw === again && !busy;
  return (
    <Overlay>
      <div className="checkin-gate" role="alertdialog" aria-labelledby="reset-title">
        <div className="gate-card checkin-card">
          <p className="gate-eyebrow">Your password</p>
          <h1 id="reset-title">{request.by ? `${request.by.split(' ')[0]} wants to reset your password` : 'Reset your password?'}</h1>
          <p className="muted">
            If you asked for this, make a new password now. You’ll be signed out on your other devices. If you didn’t ask, keep your password.
          </p>
          <PasswordField label="New password" hint={`At least ${PASSWORD_MIN} characters`} value={pw} onChange={setPw} />
          <PasswordField label="New password again" value={again} onChange={setAgain} />
          {again && pw !== again && <p className="form-error">The two passwords don’t match.</p>}
          {err && <p className="form-error">{err}</p>}
          <button className="btn primary big-btn" disabled={!ready} onClick={() => send(true)}>
            {busy ? 'Saving…' : 'Make my new password'}
          </button>
          <button className="btn" disabled={busy} onClick={() => send(false)}>
            Keep my password
          </button>
        </div>
      </div>
    </Overlay>
  );
}

const MOTION = [
  ['auto', 'Match device'],
  ['on', 'On'],
  ['off', 'Off'],
];
const LEVELS_ANIM = [
  ['on', 'On'],
  ['less', 'Less'],
  ['off', 'Off'],
];
function AppearanceDialog({ themeMenuProps, onClose, nameStyle = null, setNameStyle }) {
  useEscape(onClose);
  // Animations: name effects, decorations, profile effects, borders… "On"
  // plays them even when the iPad's Reduce Motion is on.
  const [motion, setMotion] = useLocalStorage('motion', 'auto');
  // Each kind of animation can be switched off on its own (motion.js).
  const [celebrateOn, setCelebrateOn] = useLocalStorage('anim-celebrate', true);
  const [moveOn, setMoveOn] = useLocalStorage('anim-move', true);
  const [pagesOn, setPagesOn] = useLocalStorage('anim-pages', true);
  const [tapsOn, setTapsOn] = useLocalStorage('anim-taps', true);
  const areas = {
    celebrate: [celebrateOn, setCelebrateOn],
    move: [moveOn, setMoveOn],
    pages: [pagesOn, setPagesOn],
    taps: [tapsOn, setTapsOn],
  };
  useEffect(() => {
    if (motion === 'auto') delete document.documentElement.dataset.motion;
    else document.documentElement.dataset.motion = motion;
    // useLocalStorage saves in its own effect; save here first so applyAnim reads the new choices.
    const saved = { motion, 'anim-celebrate': celebrateOn, 'anim-move': moveOn, 'anim-pages': pagesOn, 'anim-taps': tapsOn };
    for (const [k, v] of Object.entries(saved))
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {
        /* ignore */
      }
    applyAnim();
  }, [motion, celebrateOn, moveOn, pagesOn, tapsOn]);
  const deviceReduce = useMedia('(prefers-reduced-motion: reduce)');
  const allOff = motion === 'off' || (motion === 'auto' && deviceReduce);
  // 4.0: one choice, On, Less or Off, and the rest under More.
  const four = useV4();
  const [more, setMore] = useState(false);
  const now = { motion, areas: Object.fromEntries(ANIM_AREAS.map(([id]) => [id, areas[id][0] !== false])) };
  const level = animLevel({ ...now, reduce: deviceReduce });
  const setLevel = (to) => {
    const next = pickAnim(to, now, deviceReduce);
    setMotion(next.motion);
    for (const [id] of ANIM_AREAS) areas[id][1](next.areas[id]);
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog appearance${four ? ' ap4' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Appearance">
          <div className="panel-head">
            <h2>Appearance</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <ThemeMenu {...themeMenuProps} inline onClose={() => {}} />
          <div className="appearance-row">
            <div>
              <b>Animations</b>
              <span className="muted small">
                {four
                  ? level === 'off' && motion === 'auto'
                    ? 'Your device asks for less motion.'
                    : level === 'on'
                      ? 'Bursts, sliding tasks, page changes and taps.'
                      : level === 'less'
                        ? 'Only some of it moves. Pick which under More.'
                        : 'Nothing moves.'
                  : motion === 'auto'
                    ? 'Follows Reduce Motion in your device’s settings.'
                    : motion === 'on'
                      ? 'Always on.'
                      : 'Always off.'}
              </span>
            </div>
            <div className="seg" role="radiogroup" aria-label="Animations">
              {(four ? LEVELS_ANIM : MOTION).map(([id, label]) => {
                const on = (four ? level : motion) === id;
                return (
                  <button key={id} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => (four ? setLevel(id) : setMotion(id))}>
                    {label}
                  </button>
                );
              })}
            </div>
            {four && (
              <button className="link-btn appearance-more" aria-expanded={more} onClick={() => setMore(!more)}>
                More <Icon name={more ? 'chevronUp' : 'chevronDown'} size={16} />
              </button>
            )}
          </div>
          {/* The four kinds, each with its own switch (grayed out while Animations is off). */}
          {(!four || more) && <div className={`anim-areas${allOff ? ' all-off' : ''}`}>
            {four && (
              <label className="anim-area anim-match">
                <span className="grow">
                  <b>Match device</b>
                  <span className="muted small">Off by itself while Reduce Motion is on in your device’s settings.</span>
                </span>
                <span className="switch">
                  <input type="checkbox" checked={motion === 'auto'} onChange={(e) => setMotion(e.target.checked ? 'auto' : allOff ? 'off' : 'on')} />
                  <span />
                </span>
              </label>
            )}
            {ANIM_AREAS.map(([id, label, note]) => (
              <label key={id} className="anim-area">
                <span className="grow">
                  <b>{label}</b>
                  <span className="muted small">{note}</span>
                </span>
                <span className="switch">
                  <input
                    type="checkbox"
                    checked={areas[id][0] !== false}
                    disabled={allOff}
                    onChange={(e) => areas[id][1](e.target.checked)}
                  />
                  <span />
                </span>
              </label>
            ))}
          </div>}
          {nameStyle && <NameStyleSetting style={nameStyle} onChange={setNameStyle} />}
          <CoinFormatSetting />
        </div>
      </div>
    </Overlay>
  );
}

// Names (4.0): show people by their display name or their real name, and
// whether the other one shows after it in brackets. Only changes what you see.
function NameStyleSetting({ style, onChange }) {
  const sample = shownName('Sam Rivera', 'robot sam', style);
  return (
    <>
      <div className="appearance-row">
        <div>
          <b>Names</b>
          <span className="muted small">Shows as {sample}</span>
        </div>
        <div className="seg" role="radiogroup" aria-label="Show people by">
          {[
            ['display', 'Display name'],
            ['real', 'Real name'],
          ].map(([id, label]) => (
            <button key={id} role="radio" aria-checked={style.first === id} className={style.first === id ? 'on' : ''} onClick={() => onChange({ ...style, first: id })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="anim-area">
        <span className="grow">
          <b>{style.first === 'real' ? 'Display name in ( )' : 'Real name in ( )'}</b>
          <span className="muted small">{style.first === 'real' ? 'Their display name after their real name, when they have one.' : 'Their real name after their display name, when they have one.'}</span>
        </span>
        <span className="switch">
          <input type="checkbox" checked={style.other !== false} onChange={(e) => onChange({ ...style, other: e.target.checked })} />
          <span />
        </span>
      </label>
    </>
  );
}

// A small menu that closes when you tap outside it or press Escape.
function Popover({ wrap, className, onClose, children }) {
  useEffect(() => {
    const away = (e) => !e.target.closest(wrap) && onClose();
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [wrap, onClose]);
  return (
    <div className={className} role="dialog">
      {children}
    </div>
  );
}
const MeMenu = ({ onClose, children }) => (
  <Popover wrap=".me-wrap" className="me-menu" onClose={onClose}>
    {children}
  </Popover>
);

function ThemeIcon({ theme }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
  };
  if (theme === 'dark')
    return (
      <svg {...common}>
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      </svg>
    );
  if (theme === 'light')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
    </svg>
  );
}

const VIEWS = [
  ['today', 'Today'],
  ['board', 'Board'],
  ['table', 'Table'],
  ['chat', 'Chat'],
  ['arcade', 'Arcade'],
  ['shifts', 'Shifts'],
  ['lablog', 'Lab log'],
  ['milestones', 'Milestones'],
  ['parts', 'Parts'],
  ['wishlist', 'Wishlist'],
  ['checklists', 'Checklists'],
  ['runs', 'Match log'],
  ['robot', 'Robot'],
  ['resources', 'Resources'],
  ['team', 'Roster'],
  ['market', 'Market'],
  ['learn', 'Learn'],
  ['scout', 'Scout'],
  ['judging', 'Judging'],
  ['outreach', 'Outreach'],
];
// Tabs that came with 4.0 (controls.js useV4): hidden for anyone without it.
// The Arcade (arcade/ArcadePage.jsx) is #arcade's own place: without 4.0,
// #arcade stays the channel it always was.
// The Lab log (lablog/LabLogPage.jsx) is #lab-log's feed on its own page, the same way.
const V4_TABS = ['judging', 'outreach', 'arcade', 'lablog'];

function matchesFilters(t, filters, me, view) {
  const q = filters.q.trim().toLowerCase();
  const who = t.assignees || [];
  if (q && !`${t.title} ${t.description} ${t.subteam} ${who.join(' ')}`.toLowerCase().includes(q)) return false;
  if (filters.person === '__me' && !who.includes(me)) return false;
  if (filters.person === '__none' && who.length) return false;
  if (filters.person && !filters.person.startsWith('__') && !who.includes(filters.person)) return false;
  if (filters.subteam && t.subteam !== filters.subteam) return false;
  if (filters.priority && t.priority !== filters.priority) return false;
  if (filters.hideDone && t.status === 'done') return false;
  // Today's "Before the event" card: only what's due before this day.
  if (filters.dueBefore && !(t.dueDate && t.dueDate < filters.dueBefore)) return false;
  if (view === 'table' && filters.statuses.length && !filters.statuses.includes(t.status)) return false;
  return true;
}

// Once the page just asked for is drawn.
const afterDraw = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

const TRASH_DAYS = 30;
const CHAT_PAGE = 60;

const EMPTY_PINS = [];
const EMPTY_FILTERS = { q: '', person: '', subteam: '', priority: '', statuses: [], hideDone: false, dueBefore: '' };

// What components deep in the app read: people (profiles, who's online) and the lab log.
function Contexts({ people, lab, lottery, jackpot, controls, market, daily, petReq, taskKit, city, children }) {
  return (
    <ControlsContext.Provider value={controls}>
      <TaskKitContext.Provider value={taskKit}>
      <PeopleContext.Provider value={people}>
        <LabLogContext.Provider value={lab}>
          <LotteryContext.Provider value={lottery}>
          <JackpotContext.Provider value={jackpot}>
            <MarketContext.Provider value={market}>
              <DailyContext.Provider value={daily}>
                <PetRequestContext.Provider value={petReq}>
                  <CityNavContext.Provider value={city}>{children}</CityNavContext.Provider>
                </PetRequestContext.Provider>
              </DailyContext.Provider>
            </MarketContext.Provider>
          </JackpotContext.Provider>
          </LotteryContext.Provider>
        </LabLogContext.Provider>
      </PeopleContext.Provider>
      </TaskKitContext.Provider>
    </ControlsContext.Provider>
  );
}

// When the daily question's checker was last woken (DailyCard).
let dailyWarmAt = 0;

export default function Workspace({ store, actor, rename, renames, managers, shutdown, onPreview, preview, onExitPreview, onDenied }) {
  const [rawTasks, setRawTasks] = useState(null);
  const [people, setPeople] = useState([]);
  const [rawMilestones, setMilestones] = useState([]);
  const [roles, setRoles] = useState([]);
  const [parts, setParts] = useState([]);
  // Robot wishlist: the wishes, and team management's categories (null: the starting list).
  const [wishes, setWishes] = useState([]);
  const [wishesIn, setWishesIn] = useState(false); // they've arrived once (an empty list before that isn't "No wishes yet")
  const [wishCats, setWishCats] = useState(null);
  const [checklists, setChecklists] = useState([]);
  const checklistsRef = useRef(checklists);
  checklistsRef.current = checklists;
  const [rawRuns, setRuns] = useState([]);
  const [robot, setRobot] = useState({ versions: [], pins: [], layouts: [] });
  const [rawChat, setChat] = useState({}); // { [channelId]: newest messages }
  // Messages you just sent, shown the moment you tap Send, until the live
  // chat has them (same id): { [conv]: [message] }. Firestore shows a sent
  // message only once it's through its queue, which on an iPad busy loading
  // could take many seconds.
  const [sentNow, setSentNow] = useState({});
  useEffect(
    () =>
      setSentNow((prev) => {
        const next = {};
        for (const [k, list] of Object.entries(prev)) {
          const have = new Set((rawChat[k] || []).map((m) => m.id));
          const left = list.filter((m) => !have.has(m.id));
          if (left.length) next[k] = left;
        }
        return Object.keys(next).length === Object.keys(prev).length && Object.entries(next).every(([k, l]) => l.length === prev[k].length) ? prev : next;
      }),
    [rawChat],
  );
  // Under everyone's current names (a Roster rename shows on old messages at once).
  const chat = useMemo(
    () =>
      Object.fromEntries(
        [...new Set([...Object.keys(rawChat), ...Object.keys(sentNow)])].map((k) => {
          const list = rawChat[k] || [];
          const have = new Set(list.map((m) => m.id));
          const extra = (sentNow[k] || []).filter((m) => !have.has(m.id));
          const all = extra.length ? [...list, ...extra].sort((a, b) => a.at - b.at) : list;
          return [k, all.map((m) => renameMessage(m, rename))];
        }),
      ),
    [rawChat, sentNow, rename],
  );
  const [chatChannel, setChatChannel] = useLocalStorage('chat-channel', 'general');
  // Calm chat (off by default, per device): when on, animations in chat wait
  // for hover or tap. A new key, so the old saved "on" doesn't stick.
  const [calm, setCalm] = useLocalStorage('calm-chat-v2', false);
  useEffect(() => {
    document.documentElement.classList.toggle('calm-chat', calm !== false);
  }, [calm]);
  // How far you've read each conversation ({ [conv key]: ms }): saved with your
  // account so every device agrees, and on this device so it shows at once.
  // Each conversation keeps the furthest point read anywhere.
  // This person's keys on this device (personalKeys.js); Asher's preview of
  // someone else never takes over his own old keys.
  const myKey = useCallback((key) => personalKey(key, actor.name, { move: !actor.preview }), [actor.name, actor.preview]);
  useMemo(() => draftsFor(actor.name, { move: !actor.preview }), [actor.name, actor.preview]);
  const [localRead, setLocalRead] = useLocalStorage(useMemo(() => myKey('chat-read'), [myKey]), null);
  const [cloudRead, setCloudRead] = useState(undefined); // undefined until it loads
  useEffect(
    () =>
      store.subscribeChatReads(actor.name, setCloudRead, (e) => {
        console.warn('chat reads', e);
        setCloudRead((prev) => prev ?? {});
      }),
    [store, actor.name],
  );
  const chatRead = useMemo(() => {
    if (cloudRead === undefined) return localRead; // this device's copy until the account's loads
    if (!localRead && !Object.keys(cloudRead).length) return null; // first use anywhere
    const out = { ...(localRead || {}) };
    for (const [k, v] of Object.entries(cloudRead)) if (!(out[k] >= v)) out[k] = v;
    return out;
  }, [localRead, cloudRead]);
  const cloudReadNow = useRef(cloudRead);
  cloudReadNow.current = cloudRead;
  const chatReadNow = useRef(chatRead);
  chatReadNow.current = chatRead;
  // The announcement banner's ✕ hides it at once and marks it read after its Undo.
  const [hiddenAnnouncement, setHiddenAnnouncement] = useState(null);
  // Someone who may be brand new: their reads wait here until the account has
  // answered (seen.js maySaveReads), then go up in one write.
  const readsMayGo = useRef(false);
  const setChatRead = useCallback(
    (next) => {
      setLocalRead(next);
      if (!readsMayGo.current) return;
      const have = cloudReadNow.current || {};
      const ahead = Object.fromEntries(Object.entries(next).filter(([k, v]) => typeof v === 'number' && !(have[k] >= v)));
      if (Object.keys(ahead).length) store.saveChatReads(actor.name, ahead).catch((e) => console.warn('chat reads', e));
    },
    [setLocalRead, store, actor.name],
  );
  const [settings, setSettings] = useState({});
  const [cat, setCat] = useState(false);
  const [welcomed, setWelcomed] = useLocalStorage('welcome-seen-v1', false);
  // The newest "What's new" this person has seen (once per person after an update).
  const [seenVersion, setSeenVersion] = useLocalStorage(useMemo(() => myKey('seen-version'), [myKey]), null);
  // 4.0's first-open flow (src/firstOpen.js), step by step.
  const [firstRec, setFirstRec] = useLocalStorage(useMemo(() => myKey(FLOW_KEY), [myKey]), null);
  // The look on this device: light or dark, the color theme, the season's
  // look, the custom theme (the theme menu and the season's code are below),
  // and this person's own record of what they picked (myLook.js).
  const myLook = useMyLook({
    myKey,
    person: actor.name,
    rename,
    renames,
    preview: !!actor.preview,
    used: usedHere({ version: seenVersion, flow: firstRec }),
    welcomed: !!welcomed,
    previews: actor.name === REQUESTS_TO,
  });
  const { theme, setTheme, palette, setPalette, season: seasonChoice, setSeason: setSeasonChoice, custom: customTheme, setCustom: setCustomTheme } = myLook;
  const [seasonSeen, setSeasonSeen] = useState(() => {
    try {
      return Number(localStorage.getItem(myKey('coin-season-seen')) || 0);
    } catch {
      return 0;
    }
  });
  // The launch film (src/film): the press last seen on this device.
  const [filmSeen, setFilmSeen] = useState(() => {
    try {
      return Number(localStorage.getItem(myKey('film-seen')) || 0);
    } catch {
      return 0;
    }
  });
  const sawFilm = (at) => {
    setFilmSeen(at);
    try {
      localStorage.setItem(myKey('film-seen'), String(at));
    } catch {
      /* storage unavailable: the account remembers it */
    }
  };
  // New Year's (src/newyear): the last one closed on this device.
  const newYearSeenNow = () => {
    try {
      return Number(localStorage.getItem(myKey('new-year-seen')) || 0);
    } catch {
      return 0;
    }
  };
  const [newYearSeen, setNewYearSeen] = useState(newYearSeenNow);
  const sawNewYear = (year) => {
    setNewYearSeen(year);
    try {
      localStorage.setItem(myKey('new-year-seen'), String(year));
    } catch {
      /* storage unavailable: seen until the app is closed */
    }
  };
  // Page tips seen (4.0, src/tour/chapters.js): { start, [page]: when }.
  const [tipsSeen, setTipsSeen] = useLocalStorage(useMemo(() => myKey('page-tips'), [myKey]), {});
  // All of that follows the account, not the device (seen.js): allSeen is what
  // this person has seen anywhere, and `who` is 'new' (a brand new account:
  // the welcome), 'known', or 'wait' (the account's copy isn't in: nothing
  // that they may have seen already is shown).
  const [newHere, setNewHere] = useLocalStorage(useMemo(() => myKey('new-here'), [myKey]), null);
  const joinedAt = useMemo(() => joinedByName(people, [], rename).get(actor.name) || null, [people, rename, actor.name]);
  const { who, all: allSeen, account: accountSeen, loaded: accountIn, saveNow } = useSeen({
    store,
    person: actor.name,
    preview: !!actor.preview,
    device: { version: seenVersion, welcomed: !!welcomed, flow: firstRec, look: myLook.rec, coin: seasonSeen, tips: tipsSeen, film: filmSeen },
    peopleIn: people.length > 0,
    joined: joinedAt,
    newHere,
    setNewHere,
  });
  // Switch user: what's waiting to be saved goes first, and it says it's
  // working the whole time (switchUser.js; slow Wi-Fi can take many seconds).
  // The minutes in the app go too (useAppTime, further down).
  const sendTime = useRef(null);
  const saveAll = () => Promise.all([saveNow(), sendTime.current?.current()]);
  const [askSwitch, switchPopUp] = useSwitchUser({ store, actor, saveNow: saveAll });
  const readsOk = maySaveReads({ loaded: accountIn, mine: usedHere({ version: seenVersion, flow: firstRec }) });
  const readsHeld = useRef(!readsOk);
  useEffect(() => {
    readsMayGo.current = readsOk;
    if (!readsOk || !readsHeld.current || cloudRead === undefined) return;
    readsHeld.current = false;
    if (chatReadNow.current) setChatRead(chatReadNow.current); // the ones that waited
  }, [readsOk, cloudRead, setChatRead]);
  // 3.0 is the big one: everyone sees its whole log the first time they're in the new app, even on a brand-new device.
  const [seenLog30, setSeenLog30] = useLocalStorage('seen-log-3.0', false);
  const [showLog, setShowLog] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  // The page on screen. Each launch starts on Today; a quiet reload (an update)
  // keeps the page you were on.
  const [savedView, setSavedView] = useState(() => {
    try {
      return sessionStorage.getItem('view') || 'today';
    } catch {
      return 'today';
    }
  });
  const setView = useCallback((v) => {
    const go = () => {
      setSavedView(v);
      try {
        sessionStorage.setItem('view', v);
      } catch {
        /* private mode */
      }
    };
    // A page with something that isn't saved asks first (leaveGuard.js).
    if (!heldBack(v, go)) go();
  }, []);
  // Tasks is one page with two layouts (board or table).
  const [tasksMode, setTasksMode] = useLocalStorage('tasks-mode', 'board');
  // 4.0: Tasks opens on Mine (your tasks in one list), with Team and Board
  // (today's board, as it was) beside it. Phones always open on Mine.
  const [tasksTabSaved, setTasksTab] = useLocalStorage('tasks-tab', 'mine');
  const tasksTab = ['mine', 'team', 'board'].includes(tasksTabSaved) ? tasksTabSaved : 'mine';
  // Mine and Team's own search and Filter (Board keeps its filters).
  const [listFilters, setListFilters] = useLocalStorage('task-list-filters', { q: '', subteam: '', priority: '', person: '' });
  // The #parts chat beside the Parts list can be hidden (remembered on this device).
  const [partsChatOpen, setPartsChatOpen] = useLocalStorage('parts-chat-open', true);
  // Parts opened from Today's "Before the event" card start on this filter
  // (and from a wish's "In Parts", on that part's name).
  const [partsFilter, setPartsFilter] = useState('');
  const [partsQuery, setPartsQuery] = useState('');
  // The wish a notification or a part pointed at (WishlistView shows it).
  const [wishFocus, setWishFocus] = useState(null);
  // "Open Parts" on the Add to Parts toast (the api is made before showParts).
  const showPartsRef = useRef(() => {});
  // Phones get a slim top bar, a bottom tab bar, and sheets instead of the header's buttons.
  const phone = useMedia('(max-width: 760px)');
  // The Arcade's Lounge sits beside the games only with room for both (iPad landscape, computers).
  const arcadeWide = useMedia('(min-width: 1080px)');
  const showRobot = ROBOT_TAB_PEOPLE.includes(actor.name);
  const [profileDocs, setProfileDocs] = useState([]);
  // Asher's Controls (controls.js): tabs, channels, and features off for
  // everyone but him. He's never switched off himself (unless previewing).
  const [controlsDoc, setControlsDoc] = useState({});
  // Whether Controls have come in yet: Welcome waits for them, so it opens as
  // 4.0's first step (or not) from the start instead of changing under you.
  const [controlsIn, setControlsIn] = useState(false);
  useEffect(
    () =>
      store.subscribeControls((x) => {
        setControlsDoc(x);
        setControlsIn(true);
      }),
    [store],
  );
  // If either never comes (offline, an error), nothing waits on it for long.
  const [loadWaitOver, setLoadWaitOver] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLoadWaitOver(true), 4000);
    return () => clearTimeout(t);
  }, []);
  // "Apply to me too" (controlsDoc.applyToMe): his own switches apply to him
  // as well. Controls itself, and that setting, stay in his menu either way.
  const ownerHere = actor.admin && actor.name === REQUESTS_TO;
  const exempt = ownerHere && !controlsDoc.applyToMe;
  const controls = useMemo(
    () => makeControls(controlsDoc, exempt, settings.hiddenTabs, ownerHere),
    [controlsDoc, exempt, settings.hiddenTabs, ownerHere],
  );
  // 4.0 in the version log (versionGate.js): what's new, the log and the
  // Update now prompt skip it until it's on for you.
  const four = controls.v4 === true;
  // Off again when this person's workspace goes (signing out on a shared device).
  useEffect(() => {
    setHas4(four);
    return () => setHas4(false);
  }, [four]);
  const myLog = useMemo(() => visibleLog(CHANGELOG, four), [four]);
  const top = myLog[0]?.version || VERSION;
  const first30 = top.startsWith('3.0') && !seenLog30;
  // Seen, but never past the newest version this person can see (versionGate.js).
  const seen = seenFor(allSeen.version || null, top);
  // Nothing is "new" to a brand new account, or to someone whose last version
  // nobody knows (4.0 still gets them its first-open flow, below).
  useEffect(() => {
    if ((who === 'new' || (who === 'known' && !four && !seen)) && isNewer(top, seenVersion)) setSeenVersion(top);
  }, [who, four, seen, seenVersion, setSeenVersion, top]);
  // What the account knows, kept on this device too: the next open here shows
  // nothing twice, even offline.
  useEffect(() => {
    if (who !== 'known') return;
    if (!welcomed) setWelcomed(true);
    if (allSeen.version && isNewer(allSeen.version, seenVersion)) setSeenVersion(allSeen.version);
    if (Object.entries(allSeen.tips || {}).some(([id, at]) => !(tipsSeen[id] >= at))) setTipsSeen(allSeen.tips);
  }, [who, welcomed, setWelcomed, allSeen, seenVersion, setSeenVersion, tipsSeen, setTipsSeen]);
  // A look changed here is their newest pick; a device nobody has used yet
  // starts with the one on the account (useMyLook.js).
  const lookSettling = useLookSync(myLook, { who, best: allSeen.look, four, themesOn: controls.isOn('themes') });
  const whatsNew = who !== 'known'
    ? null
    : first30
      ? myLog.filter((v) => v.version === '3.0' || v.version === top)
      : (() => {
          const list = newSince(CHANGELOG, seen, four);
          return list.length ? list : null;
        })();
  const seenNew = () => {
    if (isNewer(top, seen)) setSeenVersion(top);
    setSeenLog30(true);
  };
  // Tabs: Asher turns tabs off for everyone else (controls.tabsOff, and the
  // older settings.hiddenTabs); each person orders their own (profile.tabOrder).
  const allViews = VIEWS.filter(
    ([id]) =>
      (id !== 'robot' || showRobot) &&
      (id !== 'market' || controls.isOn('coins')) &&
      (four || !V4_TABS.includes(id)) &&
      // The Arcade is #arcade's: off with it (Controls) or with chat.
      (id !== 'arcade' || (controls.channelOn('arcade') && controls.tabOn('chat'))) &&
      // The Lab log: off with the lab log (Controls); the owner still sees it.
      (id !== 'lablog' || controls.labLog !== 'off'),
  );
  const hiddenTabs = [...new Set([...(controlsDoc.tabsOff || []), ...(settings.hiddenTabs || [])])];
  // Tabs Asher hid before Controls (settings.hiddenTabs) move into Controls,
  // so Controls and Edit tabs show and change the same list.
  useEffect(() => {
    if (!ownerHere || !settings.hiddenTabs?.length) return;
    const tabsOff = [...new Set([...(controlsDoc.tabsOff || []), ...settings.hiddenTabs])];
    store
      .saveControls({ tabsOff }, actor)
      .then(() => store.saveSettings({ hiddenTabs: [] }, actor))
      .catch((e) => console.warn('move hidden tabs', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerHere, settings.hiddenTabs]);
  const myProfileDoc = profileDocs.find((d) => d.id === personId(actor.name));
  const tabOrder = myProfileDoc?.tabOrder;
  // Checklists pinned to your Today (Checklists tab), like your tab order.
  const pinnedChecklists = myProfileDoc?.pinnedChecklists || EMPTY_PINS;
  const pinsRef = useRef(pinnedChecklists);
  pinsRef.current = pinnedChecklists;
  // Phones: Today is always the first tab; then your order (Edit tabs), or
  // Board, Chat, Shifts, Parts when you haven't set one.
  const order = phone ? [...new Set(['today', ...(tabOrder || ['board', 'chat', 'shifts', 'parts'])])] : tabOrder || [];
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length + allViews.findIndex(([v]) => v === id));
  const shownViews = allViews.filter(([id]) => controls.tabOn(id));
  const byRank = (list) => [...list].sort((a, b) => rank(a[0]) - rank(b[0]));
  const views = byRank(shownViews.length ? shownViews : allViews);
  // The pages Help talks about (Board and Table are both Tasks).
  const helpPages = views.map(([id]) => (id === 'board' || id === 'table' ? 'tasks' : id));
  const [editTabs, setEditTabs] = useState(false);
  const [meMenu, setMeMenu] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // 4.0 Tasks: the search icon at the end of the tab row opens the search field (with Filter in it).
  const [taskSearch, setTaskSearch] = useState(false);
  const view = views.some(([id]) => id === savedView) ? savedView : views[0][0];
  const taskView = view === 'board' || view === 'table';
  useEffect(() => {
    if (view !== 'parts') {
      setPartsFilter('');
      setPartsQuery('');
    }
  }, [view]);
  // Page changes (Appearance): the new page fades and slides up a little.
  const scrollRef = useRef(null);
  const shownView = useRef(view);
  useLayoutEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    // Every page shares this one scroll box: a new page opens at its top, not
    // as far down as the last page was scrolled.
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    if (animOn('pages'))
      scrollRef.current?.animate(
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
  }, [view]);
  // Scrolled down: the phone header gets a hairline under it (data-scrolled on .app).
  useEffect(() => {
    const el = scrollRef.current;
    const app = el?.closest('.app');
    if (!el || !app) return;
    const mark = () => app.toggleAttribute('data-scrolled', el.scrollTop > 0);
    mark();
    el.addEventListener('scroll', mark, { passive: true });
    return () => el.removeEventListener('scroll', mark);
  }, [phone, view]);
  const [phoneSheet, setPhoneSheet] = useState(null); // 'me' | 'more' | 'filters'
  const closeSheet = useCallback(() => setPhoneSheet(null), []);
  // The on-screen keyboard: see keyboard.js (installed in main.jsx).
  const tabsRef = useRef(null);
  // On narrow screens the tab strip scrolls sideways; keep the current tab visible.
  useEffect(() => {
    tabsRef.current?.querySelector('.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [view]);
  const [filters, setFilters] = useLocalStorage('filters', EMPTY_FILTERS);
  const [openId, setOpenId] = useState(null);
  // The lab log picks the tasks you opened, moved or commented on today
  // (labLog.js): noted once per task per day, on this device and in the database.
  const touchTask = useRef(() => {});
  touchTask.current = (id) => {
    const day = dayOf(Date.now());
    if (id && !actor.preview && addLocalTouch(day, actor.name, id)) store.addLabTouch?.(day, actor.name, id);
  };
  useEffect(() => {
    if (openId) touchTask.current(openId);
  }, [openId]);
  const [newTask, setNewTask] = useState(null);
  const [toast, setToast] = useState(null); // { text, action?: { label, run } }
  const botHook = useRef(null); // brand bots hear chat messages (set once ads are ready)
  const [tasksError, setTasksError] = useState('');

  const fail = useCallback((e) => {
    console.error(e);
    setToast({ text: e?.code === 'permission-denied' ? "You don't have permission to do that." : e?.message || 'Something went wrong.', stays: true });
  }, []);
  // A save that can also fail before it's sent (Firestore throws on a value it
  // doesn't take): true, or false after saying so in plain words.
  const saved = useCallback(
    async (write) => {
      try {
        await write();
        return true;
      } catch (e) {
        fail(e?.code === 'permission-denied' ? e : Object.assign(new Error('That didn’t save. Your answers are still here, try again.'), { cause: e }));
        return false;
      }
    },
    [fail],
  );
  // true once saved; false (after the toast) if it wasn't.
  const ok = useCallback(
    (p) =>
      p.then(
        () => true,
        (e) => {
          fail(e);
          return false;
        },
      ),
    [fail],
  );
  // Loading errors name what failed, so a screenshot tells us where to look.
  // Collects every part that failed to load into one message, so nothing is hidden.
  const loadFailures = useRef(new Map());
  const loadFail = useCallback(
    (what) => (e) => {
      // Previewing as someone: their private things can't load for you; that's fine.
      if (actor.preview) return console.warn(what, e);
      console.error(what, e);
      // A refused read may mean this device was signed out (removed from the
      // team): the app checks with the server and goes to Sign in if so.
      if (e?.code === 'permission-denied') onDenied?.();
      const why =
        e?.code === 'permission-denied' ? 'the database rules need updating (ask team management)' : e?.message || 'unknown error';
      loadFailures.current.set(what, why);
      const byReason = new Map();
      for (const [name, reason] of loadFailures.current) byReason.set(reason, [...(byReason.get(reason) || []), name]);
      const text = [...byReason].map(([reason, names]) => `Couldn't load ${names.join(', ')}: ${reason}.`).join(' ');
      setToast({ text, stays: true });
    },
    [],
  );

  useEffect(
    () =>
      store.subscribeTasks(
        (ts) => {
          setTasksError('');
          setRawTasks(ts);
        },
        (e) => {
          console.error('tasks', e);
          if (e?.code === 'permission-denied') onDenied?.();
          setTasksError(
            e?.code === 'permission-denied'
              ? "This device isn't allowed to read tasks. Tap Switch and join again."
              : e?.message || String(e),
          );
        },
      ),
    [store],
  );
  useEffect(() => store.subscribePeople(setPeople, loadFail('the team list')), [store, loadFail]);
  useEffect(() => store.subscribeMilestones(setMilestones, loadFail('milestones')), [store, loadFail]);
  useEffect(() => store.subscribeRoles(setRoles, loadFail('the org chart')), [store, loadFail]);
  // New names waiting for team management to let them in (Roster, Today).
  const [joinRequests, setJoinRequests] = useState([]);
  useEffect(() => {
    if (!actor.admin || !store.subscribeJoinRequests) {
      setJoinRequests([]);
      return;
    }
    return store.subscribeJoinRequests(setJoinRequests, (e) => console.warn('join requests', e));
  }, [store, actor.admin]);
  // Whether settings have come in yet (the 4.0 first-open flow waits for them).
  const [settingsIn, setSettingsIn] = useState(false);
  useEffect(
    () =>
      store.subscribeSettings((x) => {
        // Team management's meet and off days (shared/school.js), before
        // anything renders with the new settings: every rule that counts
        // days reads them from there.
        setTeamDays(x?.teamDays || null);
        setSettings(x);
        setSettingsIn(true);
      }, loadFail('settings')),
    [store, loadFail],
  );
  useEffect(() => store.subscribeParts(setParts, loadFail('parts')), [store, loadFail]);
  // The wishlist: quiet on failure (works before the new rules are published).
  useEffect(
    () =>
      store.subscribeWishes(
        (list) => {
          setWishes(list);
          setWishesIn(true);
        },
        (e) => {
          console.warn('wishes', e);
          setWishesIn(true);
        },
      ),
    [store],
  );
  useEffect(() => store.subscribeWishCategories(setWishCats, (e) => console.warn('wish categories', e)), [store]);
  useEffect(() => store.subscribeChecklists(setChecklists, loadFail('checklists')), [store, loadFail]);
  // Resources: quiet on failure (works before the new rules are published).
  const [resources, setResources] = useState([]);
  const [diagram, setDiagram] = useState(null);
  useEffect(() => store.subscribeResources(setResources, (e) => console.warn('resources', e)), [store]);
  useEffect(() => store.subscribeDiagram('electrical', setDiagram, (e) => console.warn('diagram', e)), [store]);
  useEffect(() => store.subscribeRuns(setRuns, loadFail('the match log')), [store, loadFail]);
  // Judge interview practice runs (4.0): the Judging page and Today's "Before
  // the event" line. Quiet on failure (works before the new rules are published).
  const [judgeRuns, setJudgeRuns] = useState([]);
  useEffect(() => (four && store.subscribeJudgeRuns ? store.subscribeJudgeRuns(setJudgeRuns, (e) => console.warn('judge runs', e)) : setJudgeRuns([])), [store, four]);
  // The practice match timer (MatchTimer.jsx), over any page; "Log this run"
  // opens the Match log's form with this run (matchTimer.js runFromTimer).
  const [timerOpen, setTimerOpen] = useState(false);
  const [runDraft, setRunDraft] = useState(null);
  // Competition matches (Today's pit screen). Quiet on failure: works before
  // the new rules are published.
  const [rawMatches, setMatches] = useState([]);
  useEffect(() => store.subscribeMatches(setMatches, (e) => console.warn('matches', e)), [store]);
  // Robot batteries (batteries.js), under current names. Quiet on failure too.
  const [rawBatteries, setBatteries] = useState([]);
  useEffect(() => store.subscribeBatteries(setBatteries, (e) => console.warn('batteries', e)), [store]);
  const batteries = useMemo(
    () =>
      rawBatteries.map((b) => ({
        ...b,
        statusBy: rename(b.statusBy || ''),
        history: (b.history || []).map((h) => (h.by && rename(h.by) !== h.by ? { ...h, by: rename(h.by) } : h)),
      })),
    [rawBatteries, rename],
  );
  const batteriesRef = useRef(batteries);
  batteriesRef.current = batteries;
  useEffect(() => store.subscribeRobot(setRobot, loadFail('the robot')), [store, loadFail]);
  // Chat extras. Quiet on failure: the board works without them (e.g. before
  // the new rules are published).
  const quiet = useCallback((what) => (e) => console.warn(what, e), []);
  // Score guesses (functions/life.js predict): the Match log and the pit screen.
  const [predictions, setPredictions] = useState([]);
  useEffect(() => store.subscribePredictions(setPredictions, quiet('predictions')), [store, quiet]);
  const [channelDocs, setChannelDocs] = useState([]);
  const [dmDocs, setDmDocs] = useState([]);
  const [presence, setPresence] = useState([]);
  const [teamEmoji, setTeamEmoji] = useState([]);
  const [stickers, setStickers] = useState([]);
  useEffect(() => store.subscribeChannels(setChannelDocs, quiet('channels')), [store, quiet]);
  // Private channels (you only get yours; team management gets all) and channel
  // requests (functions/channels.js): quiet on failure, so it works before the
  // new rules are published.
  const [privateDocs, setPrivateDocs] = useState([]);
  const [channelRequests, setChannelRequests] = useState([]);
  const [chanDlg, setChanDlg] = useState(null); // 'request' | 'review'
  const requestsOn = controls.isOn('channelRequests');
  useEffect(
    () => store.subscribePrivateChannels(actor, actor.admin, setPrivateDocs, quiet('private channels')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, actor.name, actor.admin, quiet],
  );
  useEffect(() => {
    if (!requestsOn) return setChannelRequests([]);
    return store.subscribeChannelRequests(actor, actor.admin, setChannelRequests, quiet('channel requests'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, actor.name, actor.admin, quiet, requestsOn]);
  const chanWaiting = actor.admin ? channelRequests.filter((r) => r.status === 'pending').length : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => store.subscribeDms(actor, actor.admin, setDmDocs, quiet('dms')), [store, actor.name, actor.admin, quiet]);
  useEffect(() => store.subscribeProfiles(setProfileDocs, quiet('profiles')), [store, quiet]);
  // Display names (3.12, shared/displayNames.js): shown as "Display (Real Name)".
  const [displayDocs, setDisplayDocs] = useState([]);
  // How you like names shown (4.0, Appearance → Names), on this device.
  const [savedNameStyle, setNameStyle] = useLocalStorage('name-style', NAME_STYLE);
  const nameStyle = useMemo(
    () => (four ? cleanNameStyle(savedNameStyle) : NAME_STYLE),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [four, savedNameStyle?.first, savedNameStyle?.other],
  );
  useEffect(() => store.subscribeDisplayNames?.(setDisplayDocs, quiet('display names')), [store, quiet]);
  useEffect(() => store.subscribePresence(setPresence, quiet('presence')), [store, quiet]);
  useEffect(() => store.subscribeEmoji(setTeamEmoji, quiet('emoji')), [store, quiet]);
  useEffect(() => store.subscribeStickers(setStickers, quiet('stickers')), [store, quiet]);
  // Feature requests (💡). showRequests is true, or the id of one to point at.
  const [requests, setRequests] = useState([]);
  const [showRequests, setShowRequests] = useState(null);
  // /request's forms (RequestForms.jsx): { form, text, conv }, or null.
  const [askForm, setAskForm] = useState(null);
  useEffect(() => store.subscribeRequests(setRequests, quiet('requests')), [store, quiet]);
  const newRequests = actor.name === REQUESTS_TO ? requests.filter((r) => r.status === 'new').length : 0;
  // Pages and data the app downloads only when first needed (the 3D robot
  // viewer, the emoji list): fetch them quietly once the app has settled, so
  // a new version published while the app is open can't leave them missing
  // (which made opening Robot reload the whole app).
  useEffect(() => {
    const warm = () => {
      if (views.some(([id]) => id === 'robot')) (four ? loadRobot2().then((m) => m.loadViewer()) : loadRobotView()).catch(() => {});
      loadEmoji().catch(() => {});
    };
    const t = setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(warm, { timeout: 4000 }) : warm()), 5000);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Shifts (clock in/out) and the planned schedule.
  const [shifts, setShifts] = useState([]);
  const liveShifts = useRef(shifts);
  liveShifts.current = shifts;
  const [shiftPlans, setShiftPlans] = useState([]);
  // Without 4.0: the top bar's shift pop-up is open.
  const [shiftPanel, setShiftPanel] = useState(false);
  // The coin pill waits until everything the balance is counted from has
  // arrived once, so it never shows a 0 and then jumps.
  const [coinsSeen, setCoinsSeen] = useState({});
  const coinsIn = useHeard(['?Shifts', '?Coins', '?MyCoins', '?Bank']);
  const seenCoins = useCallback((k) => setCoinsSeen((s) => (s[k] ? s : { ...s, [k]: true })), []);
  useEffect(
    () =>
      store.subscribeShifts((list) => {
        setShifts(list);
        seenCoins('shifts');
      }, quiet('shifts')),
    [store, quiet, seenCoins],
  );
  useEffect(() => store.subscribeShiftPlans(setShiftPlans, quiet('shift schedule')), [store, quiet]);
  // Asking for a longer or missed shift (team management approves), and the
  // record of every change to a finished shift (team management only).
  const [shiftRequests, setShiftRequests] = useState([]);
  useEffect(() => store.subscribeShiftRequests(setShiftRequests, quiet('shift requests')), [store, quiet]);
  const [shiftEdits, setShiftEdits] = useState([]);
  useEffect(
    () => (actor.admin ? store.subscribeShiftEdits(setShiftEdits, quiet('shift changes')) : setShiftEdits([])),
    [store, quiet, actor.admin],
  );
  // Lab check-ins: today's unanswered one blocks the app until it's answered.
  const [checkins, setCheckins] = useState([]);
  useEffect(() => store.subscribeCheckins(setCheckins, quiet('lab check-ins')), [store, quiet]);

  // Notifications: the bell's list, and phone notifications on this device.
  const [allInbox, setInbox] = useState([]);
  // Notifications about something that's switched off (Controls) stay out of sight.
  const inbox = useMemo(
    () =>
      allInbox.filter((n) => {
        const [kind, id] = (n.open || '').split(/:(.*)/s);
        if (kind === 'chat') return id?.startsWith('dm:') ? controls.isOn('dms') : controls.channelOn(id);
        if (kind === 'requests') return controls.isOn('requests');
        if (n.type === 'channelRequest') return controls.isOn('channelRequests');
        if (n.type === 'checkin') return controls.isOn('checkins');
        return true;
      }),
    [allInbox, controls],
  );
  const [pushStatus, setPushStatus] = useState(() => store.pushStatus());
  // Quiet if the rules for notifications aren't published yet: the bell just stays empty.
  useEffect(
    () =>
      store.subscribeInbox(actor.name, setInbox, (e) =>
        e?.code === 'permission-denied' ? console.warn('inbox', e) : loadFail('notifications')(e),
      ),
    [store, actor.name, loadFail],
  );
  useEffect(() => {
    store.refreshPush(actor).catch((e) => console.warn('push refresh', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, actor.uid, actor.name]);
  const inboxUnread = inbox.filter((n) => !n.read).length;
  // The red number on the Home Screen icon.
  useEffect(() => {
    if (!navigator.setAppBadge) return;
    (inboxUnread ? navigator.setAppBadge(inboxUnread) : navigator.clearAppBadge()).catch(() => {});
  }, [inboxUnread]);
  const enablePush = async () => {
    try {
      const status = await store.enablePush(actor);
      setPushStatus(status);
      if (status === 'on') setToast({ text: 'Notifications are on for this device.' });
    } catch (e) {
      console.error(e);
      setPushStatus(store.pushStatus());
      setToast({ text: `Couldn't turn on notifications: ${e?.message || e}`, stays: true });
    }
  };
  const disablePush = async () => {
    try {
      setPushStatus(await store.disablePush());
    } catch (e) {
      fail(e);
    }
  };

  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  // App color theme (per device), on top of light/dark.
  const [themeMenu, setThemeMenu] = useState(false);
  // Winter (4.0, src/winter.js): this season's look on this device, if any.
  // In the season the team navy gets Winter by default; a holiday look is
  // only ever someone's own pick. Out of season it's all off by itself.
  const winter = useWinterState({ four, themesOn: controls.isOn('themes'), palette, choice: seasonChoice });
  const sysDark = useMedia('(prefers-color-scheme: dark)');
  const darkNow = theme === 'dark' || (theme === 'system' && sysDark);
  // What screens read (useWinter): the season's answer plus light or dark now (for snow's color).
  const winterShown = useMemo(() => ({ ...winter, dark: darkNow }), [winter, darkNow]);
  // Custom theme (🎨) and "match my profile" (🪞): colors, background, floating things.
  const [studio, setStudio] = useState(false);
  const shownPalette = winter.on ? winter.look : palette;
  useEffect(() => {
    if (shownPalette && controls.isOn('themes')) document.documentElement.setAttribute('data-palette', shownPalette);
    else document.documentElement.removeAttribute('data-palette');
  }, [shownPalette, controls]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 8000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);
  // undoable() (undo.js) shows here. A toast that goes away without its Undo
  // being tapped (timed out, tapped away or replaced) runs its `gone`.
  useEffect(() => setUndoSink(setToast), []);
  const lastToast = useRef(null);
  useEffect(() => {
    const prev = lastToast.current;
    lastToast.current = toast;
    if (prev && prev !== toast && prev.gone && !prev.undone) prev.gone();
  }, [toast]);

  // Show everyone under their current name, even on tasks saved before a rename.
  const allTasks = useMemo(
    () =>
      rawTasks &&
      rawTasks.map((t) =>
        t.assignees?.some((n) => rename(n) !== n) || (t.createdBy && rename(t.createdBy) !== t.createdBy)
          ? { ...t, assignees: [...new Set((t.assignees || []).map(rename))], ...(t.createdBy && { createdBy: rename(t.createdBy) }) }
          : t,
      ),
    [rawTasks, rename],
  );
  const tasks = useMemo(() => allTasks && allTasks.filter((t) => !t.deletedAt), [allTasks]);
  const trash = useMemo(() => (allTasks || []).filter((t) => t.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt), [allTasks]);
  const [showTrash, setShowTrash] = useState(false);

  // Tasks stay in Recently deleted for 30 days; a manager's device then removes them for good.
  const purged = useRef(new Set());
  useEffect(() => {
    if (!actor.admin) return;
    const cutoff = Date.now() - TRASH_DAYS * 86400000;
    for (const t of trash) {
      if (t.deletedAt < cutoff && !purged.current.has(t.id)) {
        purged.current.add(t.id);
        store.deleteTask(t.id, t.photos || []).catch((e) => console.warn('purge', e));
      }
    }
  }, [trash, actor.admin, store]);

  const milestones = useMemo(
    () => rawMilestones.map((m) => (m.owners?.some((n) => rename(n) !== n) ? { ...m, owners: [...new Set(m.owners.map(rename))] } : m)),
    [rawMilestones, rename],
  );
  // Drivers under current names, so a renamed driver still shows as picked.
  const runs = useMemo(
    () => rawRuns.map((r) => (r.drivers?.some((n) => rename(n) !== n) ? { ...r, drivers: [...new Set(r.drivers.map(rename))] } : r)),
    [rawRuns, rename],
  );

  // The Roster (roles docs: everyone on the team, seeded from the old built-in
  // list) + anyone who joined under their own name, minus people the manager removed.
  const roster = useMemo(() => {
    const removed = new Set(roles.filter((r) => r.removed).map((r) => rename(r.name)));
    const names = new Set();
    for (const r of roles) if (r.name && !r.removed) names.add(rename(r.name));
    for (const p of people) if (p.name) names.add(rename(p.name));
    return [...names].filter((n) => !removed.has(n) || n === actor.name);
  }, [people, roles, actor.name, rename]);

  // Channels: the defaults in config.js, changed or added by team management.
  const convs = useMemo(() => {
    const docs = Object.fromEntries(channelDocs.map((d) => [d.id, d]));
    const merged = new Map(
      CHANNELS.map((c, i) => [c.id, { id: c.id, name: c.id, subteam: c.subteam, announce: !!c.announce, order: i, topic: c.topic || '' }]),
    );
    for (const d of channelDocs)
      merged.set(d.id, { ...(merged.get(d.id) || { name: d.id, order: 99 }), ...d, announce: d.id === 'announcements' });
    // Private channels: yours, and (team management) the ones you're not in.
    const priv = privateDocs
      .filter((d) => !d.deleted)
      .map((d) => ({ ...d, announce: false, private: true, members: (d.members || []).map(rename) }))
      .map((d) => ({ ...d, mine: d.members.includes(actor.name) }));
    for (const d of priv) merged.set(d.id, d);
    const exists = (c) => !c.deleted || c.id === 'announcements' || c.id === 'general';
    const shown = (c) => exists(c) && controls.channelOn(c.id);
    // Switched off or not: Controls lists these, or one that's off for its
    // owner too (Apply to me too) couldn't be turned back on.
    const everyChannel = [...merged.values()]
      .filter((c) => exists(c) && (!c.private || c.mine))
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
    const channels = everyChannel
      .filter(shown)
      .map((c) => ({ ...c, key: c.id, kind: 'channel', label: `#${c.name}` }));
    const teamPrivate = actor.admin
      ? priv.filter((c) => !c.mine && shown(c)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ ...c, key: c.id, kind: 'channel', label: `#${c.name}` }))
      : [];
    const dms = dmDocs
      .map((d) => {
        const ppl = [...new Set((d.people || []).map(rename))];
        const others = ppl.filter((n) => n !== actor.name);
        const label = d.name || others.join(', ') || actor.name;
        const short = d.name || (others.length === 1 ? others[0] : others.map((n) => n.split(' ')[0]).join(', '));
        return { ...d, key: `dm:${d.id}`, kind: 'dm', people: ppl, label, short, mine: ppl.includes(actor.name) };
      })
      .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
    const dmsOn = controls.isOn('dms');
    return {
      channels,
      everyChannel,
      dms: dmsOn ? dms.filter((d) => d.mine) : [],
      teamDms: dmsOn ? dms.filter((d) => !d.mine) : [],
      teamPrivate,
      allChannelIds: [...merged.keys(), ...Object.keys(docs), ...privateDocs.map((d) => d.id)],
    };
  }, [channelDocs, privateDocs, dmDocs, rename, actor.name, actor.admin, controls]);
  const allConvs = useMemo(() => [...convs.channels, ...convs.dms, ...convs.teamDms, ...convs.teamPrivate], [convs]);
  // 4.0's Arcade (arcade/ArcadePage.jsx): #arcade opens there, never as a
  // channel in Chat. Off (Controls, or no 4.0): #arcade is the channel it was.
  const arcadeConv = convs.channels.find((c) => c.key === 'arcade') || null;
  const arcadeOn = four && !!arcadeConv && views.some(([id]) => id === 'arcade');
  // 4.0's Lab log (lablog/LabLogPage.jsx): #lab-log's feed is a page, and
  // #lab-log isn't a chat any more (its messages hold the page's reactions
  // and comments). Without 4.0, or with the lab log off: #lab-log as it was.
  const labConv = convs.channels.find((c) => c.key === 'lab-log') || null;
  const labOn = four && views.some(([id]) => id === 'lablog');
  const hiddenConv = (key) => (arcadeOn && key === 'arcade') || (labOn && key === 'lab-log');
  const currentConv =
    allConvs.find((c) => c.key === chatChannel && !hiddenConv(c.key)) || convs.channels.find((c) => c.id === 'general') || convs.channels.find((c) => !hiddenConv(c.key)) || convs.channels[0];
  // The Lab log: what it was asked to open ({ n, tab, log }).
  const [labAsk, setLabAsk] = useState({ n: 0 });
  const openLabLog = useCallback(
    (route = {}) => {
      setView('lablog');
      setLabAsk((a) => ({ ...route, n: a.n + 1 }));
    },
    [setView],
  );
  // The Arcade: what it was asked to open ({ n, tab, sheet, game, … }), and
  // whether its Lounge is on screen (then #arcade is read).
  const [arcadeAsk, setArcadeAsk] = useState({ n: 0 });
  const [arcadeLounge, setArcadeLounge] = useState(false);
  const openArcade = useCallback(
    (route = {}) => {
      setView('arcade');
      setArcadeAsk((a) => ({ ...route, n: a.n + 1 }));
    },
    [setView],
  );
  // #parts also shows inside the Parts tab; the conversation on screen is that or the Chat tab's.
  // (Not when the Chat tab is switched off in Controls: chat is hidden everywhere.)
  const partsConv = controls.tabOn('chat') ? convs.channels.find((c) => c.id === 'parts') : null;
  // 4.0 phones: Chat opens on the list of chats (chat/ChatHome.jsx); a
  // conversation opens over it, full screen, and Back returns to the list.
  // Nothing is read while the list is on screen.
  const [chatHome, setChatHome] = useState(true);
  const chatListShown = four && phone && view === 'chat' && chatHome;
  const chatConvFull = four && phone && view === 'chat' && !chatHome;
  // Arriving in a conversation from the list or a notification: the text box
  // is ready (focus), or a message from search is shown (jump).
  const [chatArrive, setChatArrive] = useState({ focus: false, jump: null, n: 0 });
  const shownConv =
    view === 'chat' ? (chatListShown ? null : currentConv) : view === 'parts' ? (partsChatOpen && !four ? partsConv : null) : view === 'arcade' && arcadeOn && arcadeLounge ? arcadeConv : view === 'lablog' && labOn ? labConv : null;
  // 4.0's list: each conversation's newest message, while Chat is open (null
  // for none; a key that isn't here yet isn't known yet, see chatList.js).
  const [lastMsgs, setLastMsgs] = useState({});
  const lastKeys = four && view === 'chat' ? [...convs.channels, ...convs.dms, ...(actor.admin ? [...convs.teamDms, ...convs.teamPrivate] : [])].map((c) => c.key).join('|') : '';
  useEffect(() => {
    if (!lastKeys) return undefined;
    // The first ones go in together, once every chat has answered (or after a
    // second), so the list falls into place once instead of row by row.
    const keys = lastKeys.split('|');
    const waiting = new Set(keys);
    let first = {};
    const put = (got) => setLastMsgs((all) => (Object.keys(got).every((k) => all[k] === got[k]) ? all : { ...all, ...got }));
    const flush = () => {
      if (first) put(first);
      first = null;
    };
    const got = (key, m) => {
      if (!first) return put({ [key]: m });
      first[key] = m;
      waiting.delete(key);
      if (!waiting.size) flush();
    };
    const timer = setTimeout(flush, 1000);
    // A chat that can't be read counts as one with nothing in it.
    const failed = (key) => (first ? got(key, first[key] || null) : setLastMsgs((all) => (key in all ? all : { ...all, [key]: null })));
    const stops = keys.map((key) => store.subscribeNewest(key, (m) => got(key, m), () => failed(key)));
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop?.());
    };
  }, [lastKeys, store]);

  // Live chat for every channel and my DMs (for unread counts), plus a team DM
  // being viewed. The conversation on screen and #announcements (its required
  // polls and banner) get their whole last page; every other one only what's
  // newer than you've read (the same unread counts and previews), so a start
  // doesn't download every conversation's last page. Entries: "key" for a
  // whole page, "key>since" for just the unread.
  const liveKeys = useMemo(() => {
    const keys = [...convs.channels, ...convs.dms].map((c) => c.key);
    if (view === 'chat' && currentConv && !keys.includes(currentConv.key)) keys.push(currentConv.key);
    const whole = (key) => !store.subscribeUnread || key === shownConv?.key || key === 'announcements' || (key === 'arcade' && view === 'arcade');
    return keys
      .map((key) => (whole(key) ? key : chatRead?.[key] != null ? `${key}>${chatRead[key]}` : ''))
      .filter(Boolean)
      .join('|');
  }, [convs, view, currentConv, shownConv, chatRead, store]);
  // #arcade's whole newest page is here, not only what's unread (the Lounge says Loading until then).
  // Every chat's: a conversation just opened says it's loading, not that it's empty.
  const [wholeChats, setWholeChats] = useState({});
  const arcadeWhole = !!wholeChats.arcade;
  const chatSubs = useRef(new Map());
  useEffect(() => {
    const want = new Set(liveKeys.split('|').filter(Boolean));
    for (const [sub, stop] of chatSubs.current)
      if (!want.has(sub)) {
        stop();
        chatSubs.current.delete(sub);
      }
    for (const sub of want) {
      if (chatSubs.current.has(sub)) continue;
      const [key, since] = sub.split('>');
      const got = (msgs) => {
        setChat((all) => ({ ...all, [key]: msgs }));
        const whole = since === undefined;
        setWholeChats((all) => (!!all[key] === whole ? all : { ...all, [key]: whole }));
      };
      const onError = key.startsWith('dm:') ? quiet('dm') : loadFail('chat');
      chatSubs.current.set(
        sub,
        since === undefined ? store.subscribeChannel(key, CHAT_PAGE, got, onError) : store.subscribeUnread(key, Number(since), CHAT_PAGE, got, onError),
      );
    }
  }, [liveKeys, store, loadFail, quiet]);
  // Cleared too: React's dev mode runs every effect twice, and a stopped
  // subscription left in the map was never started again (dev only).
  useEffect(
    () => () => {
      chatSubs.current.forEach((stop) => stop());
      chatSubs.current.clear();
    },
    [],
  );

  // People: pictures, statuses, org info, and who's online (rechecked when a dot would change).
  const profiles = useMemo(() => buildProfiles(profileDocs, rename), [profileDocs, rename]);
  const displays = useMemo(() => displayMap(displayDocs, rename), [displayDocs, rename]);
  const actorRef = useRef(actor);
  actorRef.current = actor;
  const peopleInfo = useMemo(() => buildPeopleInfo(roster, roles, rename), [roster, roles, rename]);
  // The clock moves on only when something shown changes: someone's "typing…"
  // or online dot running out, or a new minute (coins count a running shift by
  // the minute). Ticking every 2 seconds redrew the whole app, chat and all,
  // even with nothing new, which an iPad feels.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = Date.now();
    let next = Math.floor(t / 60000) * 60000 + 60000;
    for (const p of presence)
      for (const end of [(p.typingAt || 0) + TYPING_MS, (p.at || 0) + ONLINE_MS]) if (end > t && end < next) next = end;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(250, next - t + 50));
    return () => clearTimeout(timer);
  }, [presence, now]);
  // The season's competitions (functions/shared/competitions.js). The next one
  // by the team's day drives the countdowns, "Before the event", the pit
  // screen, the competition ads and /countdown; null when none is coming up.
  const compDay = teamDay(now);
  const competitions = useMemo(() => competitionList(settings), [settings]);
  const nextComp = useMemo(() => nextCompetition(competitions, compDay), [competitions, compDay]);
  // The day the competition ad pack counts to ('' with none coming up).
  const competitionDate = countdownDay(nextComp, compDay);
  const [compsOpen, setCompsOpen] = useState(false);
  // Running behind (functions/shared/matches.js): unplayed matches move later
  // by team management's delay, for every screen that shows a match time.
  const matches = useMemo(() => withDelay(rawMatches, settings, compDay), [rawMatches, settings.compDelay, compDay]);
  // Inactive members (functions/shared/activity.js, the same rule as the
  // server): 3 weeks with no lab time, or marked on the Roster. They drop off
  // the leaderboards and the check-in's "hasn't answered", and check-ins and
  // required polls don't ask them. Rechecked each minute.
  const minute = Math.floor(now / 60000) * 60000;
  const activity = useMemo(
    () => teamActivity(roster, { shifts, people, roles, overrides: settings.inactive, rename, now: minute, managers }),
    [roster, shifts, people, roles, settings.inactive, rename, minute, managers],
  );
  const inactiveKey = [...inactiveSet(activity)].sort().join('\n');
  const inactive = useMemo(() => new Set(inactiveKey ? inactiveKey.split('\n') : []), [inactiveKey]);
  const meInactive = inactive.has(actor.name);
  // The people the leaderboards rank (you're always on your own).
  const ranked = useMemo(() => roster.filter((n) => !inactive.has(n) || n === actor.name), [roster, inactive, actor.name]);
  const online = useMemo(() => {
    const out = new Set();
    for (const p of presence) if (p.name && (p.at || 0) > now - ONLINE_MS) out.add(rename(p.name));
    out.add(actor.name);
    return out;
  }, [presence, now, rename, actor.name]);
  const typingIn = useCallback(
    (key) => [
      ...new Set(
        presence
          .filter((p) => p.typing === key && (p.typingAt || 0) > now - TYPING_MS && rename(p.name || '') !== actor.name)
          .map((p) => rename(p.name)),
      ),
    ],
    [presence, now, rename, actor.name],
  );
  const [profileFor, setProfileFor] = useState(null);
  const [editProfileFor, setEditProfileFor] = useState(null);
  // Pet battles (3.3): the Battle sheet, from a pet's Battle button anywhere (battles.js).
  const [battleAsk, setBattleAsk] = useState(null);
  useEffect(() => onAskBattle(setBattleAsk), []);
  // What everyone sees of a profile: Controls can switch looks off (profileView).
  const shownProfiles = useMemo(
    () => (controls.exempt ? profiles : new Map([...profiles].map(([n, p]) => [n, profileView(p, controls.isOn)]))),
    [profiles, controls],
  );
  // Whether anyone's photo is known yet (until then a plain circle, not initials).
  const photosIn = useHeard('Profiles');
  // The loading screen goes once the first page has something to show.
  useSplashReady(tasks !== null || !!tasksError);
  const peopleCtx = useMemo(
    () => ({
      // Every lookup takes old names too (anything saved before a rename).
      photoOf: (name) => shownProfiles.get(rename(name))?.photo?.url || '',
      photosIn,
      profileOf: (name) => shownProfiles.get(rename(name)),
      isOnline: (name) => online.has(rename(name)),
      infoOf: (name) => peopleInfo.get(rename(name)) || { subteams: [], responsibilities: [], title: '', color: '' },
      // Display names (3.12): the one someone picked ('' if none), and the
      // name as shown to others, "Display (Real Name)" (components/common.jsx DisplayName).
      displayOf: (name) => displays.get(rename(name)) || '',
      // How this person likes names shown (4.0: Appearance → Names).
      partsOf: (name) => nameParts(rename(name || ''), displays.get(rename(name || '')), nameStyle),
      partsFor: (real, display) => nameParts(real, display, nameStyle),
      labelOf: (name) => shownName(rename(name || ''), displays.get(rename(name || '')), nameStyle),
      setDisplayName: (req) => (store.displayName ? Promise.resolve(store.displayName(req, actorRef.current)).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })) : Promise.resolve({ note: { title: 'Not available here.' } })),
      rename,
      roster,
    }),
    [shownProfiles, photosIn, online, peopleInfo, roster, rename, displays, store, nameStyle],
  );
  const openPerson = useCallback((name) => setProfileFor(name), []);
  // Going back: a pop-up opened from another pop-up returns to it when it's
  // closed (✕, Cancel, Escape, or Save), like a phone's back button.
  // Entries: { child, value, restore }. `value` (a name, a task id) keeps an
  // old entry from firing when the same kind of pop-up is opened elsewhere.
  const backStack = useRef([]);
  const openFrom = useCallback((child, value, restore) => {
    backStack.current = [...backStack.current.slice(-20), { child, value, restore }];
  }, []);
  const goBack = useCallback((child, value) => {
    const top = backStack.current[backStack.current.length - 1];
    if (!top || top.child !== child || (top.value !== undefined && value !== undefined && top.value !== value)) return;
    backStack.current = backStack.current.slice(0, -1);
    top.restore();
  }, []);
  const clearBack = useCallback(() => (backStack.current = []), []);
  const [fullProfileFor, setFullProfileFor] = useState(null);
  // Private notes about teammates (only you see yours).
  const [notes, setNotes] = useState({});
  useEffect(() => store.subscribeNotes(actor.name, setNotes, (e) => console.warn('notes', e)), [store, actor.name]);
  const lastSeenOf = useCallback(
    (name) => Math.max(0, ...presence.filter((p) => rename(p.name || '') === name).map((p) => p.at || 0)),
    [presence, rename],
  );
  const myProfile = profiles.get(actor.name);
  const myColor = peopleInfo.get(actor.name)?.color;
  const profileTheme = useMemo(() => themeFromProfile(myProfile, myColor), [myProfile, myColor]);
  // Themes switched off (Controls): everyone gets the standard look.
  const activeTheme = !controls.isOn('themes')
    ? null
    : winter.on
      ? lookTheme(winter.lookDef)
      : palette === 'custom'
      ? { ...CUSTOM_DEFAULT, ...customTheme }
      : palette === 'profile'
        ? profileTheme
        : PALETTES.find((p) => p.id && p.id === palette)
          ? presetTheme(PALETTES.find((p) => p.id === palette))
          : null;
  const themeKey = JSON.stringify(activeTheme);
  useEffect(() => {
    applyThemeVars(themeKey === 'null' ? null : JSON.parse(themeKey));
  }, [themeKey]);
  // Next time, index.html knows to show 4.0's loading screen, in these colors.
  // (Not having 4.0 only counts once the server has said so.)
  const controlsSure = useSure('Controls');
  useEffect(() => {
    if (actor.preview) return;
    if (four) noteLoading(isDemo);
    else if (controlsSure) forgetLoading(isDemo);
  }, [four, controlsSure, themeKey, actor.preview]);
  const gradeOf = useCallback((name) => peopleInfo.get(name)?.grade || 9, [peopleInfo]);
  const today = todayISO();
  // Previewing: required screens you skipped (polls, check-ins, a missing lab log).
  const [previewSkipped, setPreviewSkipped] = useState([]);
  const skipInPreview = actor.preview ? (key) => () => setPreviewSkipped((list) => [...list, key]) : null;
  // Today's check-in. With 4.0 it's a card on Today with your usual answer as
  // one button (NeedsNow.jsx); the pop-up stays for people with no usual yet,
  // or when Asher turns "Ask with a pop-up" on in Controls.
  const todayCheckin = controls.isOn('checkins') && !meInactive ? checkins.find((c) => c.date === today && openSlots(c).length) || null : null;
  const myUsual = useMemo(
    () => (todayCheckin && four ? usualFor(todayCheckin, usualAnswer(actor.name, today, checkins, { rename })) : null),
    [todayCheckin, four, actor.name, today, checkins, rename],
  );
  // A quiet one (New day) came with no notification, so the app itself asks,
  // with your usual already picked, instead of leaving it to Today's card.
  // Once your last time it asks about is over there's nothing left to answer,
  // so it's never in your way in the evening (it's still in Shifts).
  const checkinOver = (c) => Date.now() >= (timesOver(c.date, c, settings.autoShiftTimes, gradeOf(actor.name)) ?? 0);
  const checkinCard = !!(todayCheckin && four && myUsual && !controls.doc?.checkinPopup && !todayCheckin.quiet);
  const pendingCheckin =
    controls.isOn('checkins') &&
    !meInactive &&
    !checkinCard &&
    checkins.find(
      (c) =>
        c.date === today &&
        openSlots(c).length &&
        !checkinOver(c) &&
        !answeredAll(c, answerOf(c, actor.name, rename)) &&
        !previewSkipped.includes(`checkin:${c.id}`),
    );
  const upcomingCheckins = checkins
    .filter((c) => c.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));

  // How long the app is open, for your own Season Wrapped (4.0).
  sendTime.current = useAppTime({ store, actor, on: controls.v4 === true && !actor.preview });
  // Heartbeat: this device is online while the app is open and visible.
  useEffect(() => {
    const beat = () => store.setPresence(actor, { at: document.visibilityState === 'visible' ? Date.now() : 0 }).catch(() => {});
    beat();
    const t = setInterval(() => document.visibilityState === 'visible' && beat(), 60000);
    document.addEventListener('visibilitychange', beat);
    window.addEventListener('pagehide', beat);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', beat);
      window.removeEventListener('pagehide', beat);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, actor.uid, actor.name]);

  // Notification settings per conversation (announcements and DMs default to all).
  const levelOf = useCallback(
    (c) => {
      const saved = profiles.get(actor.name)?.notify?.[c.key];
      const fallback = c.kind === 'dm' || c.announce ? 'all' : 'mentions';
      return { value: saved || fallback, isDefault: !saved || saved === fallback };
    },
    [profiles, actor.name],
  );
  // The list's last message for each chat: what Chat's own subscription got,
  // or a newer one in the conversations the app already follows.
  const chatLast = useMemo(() => {
    const out = { ...lastMsgs };
    for (const [k, list] of Object.entries(chat)) {
      const m = list?.[list.length - 1];
      if (m && !(out[k]?.at >= m.at)) out[k] = m;
    }
    return out;
  }, [lastMsgs, chat]);

  // Unread chat: other people's messages newer than what you've read (on any
  // device). On first use everything already there counts as read.
  useEffect(() => {
    // First use, or a channel added since: start it as "read up to now". A new
    // DM starts unread, so its first message shows up. Not before your
    // account's copy has loaded (a new device would mark everything read).
    if (cloudRead === undefined) return;
    const keys = [...convs.channels, ...convs.dms];
    if (chatRead === null) setChatRead(Object.fromEntries(keys.map((c) => [c.key, c.kind === 'dm' ? (c.createdAt || 1) - 1 : Date.now()])));
    else if (keys.some((c) => !(c.key in chatRead))) {
      setChatRead({ ...Object.fromEntries(keys.map((c) => [c.key, c.kind === 'dm' ? (c.createdAt || 1) - 1 : Date.now()])), ...chatRead });
    }
  }, [chatRead, setChatRead, convs, cloudRead]);
  const unread = useMemo(() => {
    const out = {};
    const myRoles = peopleInfo.get(actor.name)?.subteams || [];
    for (const c of [...convs.channels, ...convs.dms]) {
      const since = chatRead?.[c.key] ?? Date.now();
      // A post that came with 4.0 is hidden without it (Message.jsx messageShows), so it isn't unread either.
      // Trotbot's #lab-log day cards never count (shared/chatList.js countsAsUnread).
      const fresh = (chat[c.key] || []).filter(
        (m) =>
          m.at > since &&
          !sentByMe(m, actor, rename) &&
          !m.deleted &&
          !m.moved &&
          (four || !v4Message(m, actor.name)) &&
          countsAsUnread(m, c.key) &&
          // The Arcade's Lounge: the game cards are in the Arcade's own lists, not unread talk.
          !(arcadeOn && c.key === 'arcade' && !loungeShows(m)),
      );
      const pinged = (m) => (m.mentions || []).includes(actor.name) || m.everyone || (m.roles || []).some((r) => myRoles.includes(r));
      // Announcements and DMs always count as important (red), like a mention.
      const forMe = c.announce || c.kind === 'dm' ? fresh : fresh.filter(pinged);
      const important = forMe.length;
      const muted = levelOf(c).value === 'none';
      // mention: the newest of them (4.0's Today puts it on a card with Reply).
      // pings: the ones that really mention you (4.0's chat list shows an @).
      out[c.key] = { count: fresh.length, mentions: important, muted, mention: forMe.at(-1) || null, pings: fresh.filter(pinged).length };
    }
    return out;
  }, [chat, chatRead, actor, convs, levelOf, peopleInfo, rename, four, arcadeOn]);
  // With the Arcade, #arcade counts on the Arcade (its Lounge and the games
  // waiting on you), not on Chat.
  // With the Lab log, #lab-log's comments count on the Lab log, not on Chat.
  const chatUnread = useMemo(() => {
    if (!(arcadeOn && unread.arcade) && !(labOn && unread['lab-log'])) return unread;
    const { arcade: _arcade, 'lab-log': _lab, ...rest } = unread;
    return { ...rest, ...(!arcadeOn && _arcade && { arcade: _arcade }), ...(!labOn && _lab && { 'lab-log': _lab }) };
  }, [unread, arcadeOn, labOn]);
  // The Lab log's number: new comments on your logs and ones that mention you.
  const labCount = useMemo(() => {
    if (!labOn || levelOf(labConv || { key: 'lab-log' }).value === 'none') return 0;
    const since = chatRead?.['lab-log'] ?? Date.now();
    const pid = personId(actor.name);
    return (chat['lab-log'] || []).filter(
      (m) => m.at > since && isComment(m) && !m.deleted && !sentByMe(m, actor, rename) && ((m.mentions || []).map(rename).includes(actor.name) || logIsBy(m.labLog, pid)),
    ).length;
  }, [labOn, labConv, levelOf, chatRead, chat, actor, rename]);
  // Muted conversations don't count toward the Chat tab badge (mentions still do).
  const unreadTotal = Object.values(chatUnread).reduce((s, u) => s + (u.muted ? u.mentions : u.count), 0);
  // The Arcade's games still going (however far back in #arcade they are).
  const [arcadeLive, setArcadeLive] = useState([]);
  useEffect(() => {
    if (!arcadeOn || !store.subscribeLiveGames) return setArcadeLive([]);
    return store.subscribeLiveGames(setArcadeLive, () => {});
  }, [arcadeOn, store]);
  // Only games a teammate is in count (not practice against Trotbot, and not
  // your own unfinished blackjack hand): 20 of those looked like 20 messages.
  const arcadeWaiting = useMemo(() => {
    if (!arcadeOn) return 0;
    const by = new Map();
    for (const m of [...arcadeLive, ...(chat.arcade || [])]) by.set(m.id, m);
    return splitWaiting(waitingOn([...by.values()].map((m) => renameMessage(m, rename)), actor.name), actor.name).team.length;
  }, [arcadeOn, arcadeLive, chat.arcade, rename, actor.name]);
  const arcadeLoungeNew = unread.arcade ? (unread.arcade.muted ? unread.arcade.mentions : unread.arcade.count) : 0;
  const arcadeCount = arcadeOn ? arcadeLoungeNew + arcadeWaiting : 0;
  // Newest unread announcement from someone else, shown as a banner on the board.
  const announcement = useMemo(() => {
    const since = chatRead?.announcements ?? Date.now();
    const fresh = (chat.announcements || []).filter((m) => m.at > since && !sentByMe(m, actor, rename) && !m.deleted);
    return fresh[fresh.length - 1] || null;
  }, [chat, chatRead, actor, rename]);
  const unreadMentions = Object.values(unread).reduce((s, u) => s + u.mentions, 0);
  // A required poll in #announcements this person hasn't voted on yet (asked
  // when they open the app, like a lab check-in).
  const pendingPoll = useMemo(() => {
    if (meInactive || !controls.isOn('requiredPolls') || !controls.isOn('polls') || !controls.channelOn('announcements')) return null;
    return (chat.announcements || []).find(
      (m) =>
        m.poll?.required &&
        !m.poll.closed &&
        !m.deleted &&
        rename(m.by || '') !== actor.name &&
        !hasAnswered(m, actor.name, rename) &&
        !previewSkipped.includes(`poll:${m.id}`),
    );
  }, [chat, actor.name, rename, controls, previewSkipped, meInactive]);

  // Mark the open channel read while it's on screen.
  useEffect(() => {
    if (!shownConv || !chatRead) return;
    const markRead = () => {
      if (document.visibilityState !== 'visible') return;
      const key = shownConv.key;
      const msgs = chat[key] || [];
      const newest = msgs.length ? msgs[msgs.length - 1].at : 0;
      if (key && newest > (chatRead[key] || 0)) setChatRead({ ...chatRead, [key]: newest });
    };
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [chat, shownConv, chatRead, setChatRead]);

  // Lets api.create see the current filters without rebuilding api on every change.
  const filterState = useRef();
  filterState.current = { filters, view, taskView, tasksTab: four ? tasksTab : 'board' };
  const typingSent = useRef(0);

  // Store calls wrapped with the signed-in person and error reporting.
  // What slash commands look up (commands.js): filled in further down, once
  // coins and shifts are known; api reads it when a command runs.
  const cmdData = useRef({});
  // The server's balance from each coin answer, checked against ours (coinSync.js).
  const coinSync = useRef(null);
  // Battery changes with Undo (see setBatteryStatus below).
  const changeBatteriesUndo = useCallback(
    (changes, text) => {
      const list = batteriesRef.current;
      const before = changes.map(({ id, patch }) => {
        const was = list.find((b) => b.id === id) || {};
        return { id, patch: Object.fromEntries(Object.keys(patch).map((k) => [k, was[k] ?? (k === 'history' ? [] : '')])) };
      });
      const p = store.changeBatteries(changes).catch(fail);
      undoable({ text, undo: () => store.changeBatteries(before).catch(fail) });
      return p;
    },
    [store, fail],
  );
  const api = useMemo(
    () => ({
      // quiet: the caller says it was added (4.0's quick add, Make a task).
      create: async (data, { quiet: hush = false } = {}) => {
        let id;
        try {
          id = await store.createTask(data, actor);
        } catch (e) {
          return fail(e);
        }
        // A new task that the current filters hide looks like it never saved.
        const { filters: f, view: v, taskView: onTasks, tasksTab: tab } = filterState.current;
        if (!hush && onTasks && tab === 'board' && !matchesFilters(newTaskDefaults(data), f, actor.name, v)) {
          setToast({
            text: 'Task added, but your filters are hiding it.',
            action: { label: 'Clear filters', run: () => setFilters(EMPTY_FILTERS) },
          });
        }
        return id;
      },
      update: (task, patch) => {
        touchTask.current(task.id);
        // Finishing a task: a little burst where you tapped (Celebrations).
        if (patch.status === 'done' && task.status !== 'done') celebrate();
        // true once saved, false (after the toast) if it wasn't (the circle puts its row back).
        return ok(store.updateTask(task.id, patch, actor, task));
      },
      // Take a task nobody has (Mine). false: someone else has it; null: it couldn't be saved.
      take: async (task) => {
        touchTask.current(task.id);
        try {
          if (await store.takeTask(task.id, actor, task)) return true;
          setToast(problem('Someone just took this one.'));
          return false;
        } catch (e) {
          fail(e);
          return null;
        }
      },
      // One change to a task's checklist or links, on the newest copy (shared/taskLists.js).
      updateList: (task, field, op) => {
        touchTask.current(task.id);
        return store.updateTaskList(task.id, field, op, actor, task).catch(fail);
      },
      remove: async (task) => {
        try {
          await store.trashTask(task.id, actor);
        } catch (e) {
          return fail(e);
        }
        setToast({
          text: `Deleted “${task.title || 'Untitled'}”.`,
          action: { label: 'Undo', run: () => store.trashTask(task.id, actor, true).catch(fail) },
        });
      },
      restore: (task) => store.trashTask(task.id, actor, true).catch(fail),
      deleteForever: (task) => store.deleteTask(task.id, task.photos || []).catch(fail),
      addPhoto: async (task, file) => {
        try {
          await store.addTaskPhoto(task.id, await preparePhoto(file), actor);
        } catch (e) {
          fail(
            e?.code === 'storage/unauthorized'
              ? { message: 'Photo upload was blocked. The photo storage rules may need setting up (ask team management).' }
              : e,
          );
        }
      },
      removePhoto: (task, photo) => store.removeTaskPhoto(task.id, photo, actor).catch(fail),
      comment: (task, text) => {
        touchTask.current(task.id);
        return store.addComment(task.id, text, actor).catch(fail);
      },
      subscribeActivity: (id, cb) => store.subscribeActivity(id, cb, fail),
      createMilestone: (data) => store.createMilestone(data, actor).catch(fail),
      updateMilestone: (m, patch) => store.updateMilestone(m.id, patch, actor).catch(fail),
      deleteMilestone: (m, linked) =>
        store
          .deleteMilestone(
            m.id,
            linked.map((t) => t.id),
          )
          .catch(fail),
      saveRole: (data) => store.saveRole(personId(data.name), data, actor).catch(fail),
      // Roster: 'inactive', 'active' (keep active), or '' (back to the 3-week rule).
      setActiveMode: async (name, mode) => {
        try {
          const r = await store.setActiveMode(name, mode, actor);
          if (r?.error) throw new Error(r.error);
        } catch (e) {
          fail(e);
        }
      },
      // The owner: team management on or off for someone (functions/managers.js).
      setManager: async (name, on) => {
        try {
          const r = await store.setManager(name, on, actor);
          if (r?.error) throw new Error(r.error);
          return true;
        } catch (e) {
          fail(e);
          return false;
        }
      },
      // Team management: let a new name in, or turn it away (the account function).
      answerJoin: async (name, approve) => {
        try {
          const r = await store.account({ action: approve ? 'approve' : 'turnAway', name });
          if (r?.error) throw new Error(r.error);
          return true;
        } catch (e) {
          fail(e);
          return false;
        }
      },
      // Through the server (it refuses a manager's name, Asher's, or anyone
      // else's); true when it went through.
      renamePerson: async (oldName, newName, role) => {
        try {
          const r = await store.renamePerson(oldName, newName, role, actor);
          if (r?.error) throw new Error(r.error);
          return true;
        } catch (e) {
          fail(e);
          return false;
        }
      },
      saveSettings: (patch) => store.saveSettings(patch, actor).catch(fail),
      // true once the server has it, false (after the toast) if it wouldn't take it.
      saveCoinSettings: (coins) => ok(store.saveSettings({ coins }, actor)),
      // The lab check-in schedule, from what was on screen to what it should be:
      // only what changed is saved, with what's gone taken out (data/merge.js).
      saveSchedule: async (was, next) => {
        const change = mapChange(was, next);
        if (change) await store.saveSettings({ checkinSchedule: change }, actor).catch(fail);
      },
      saveAdSettings: (cfg) => store.saveAdSettings(JSON.parse(JSON.stringify(cfg)), actor).catch(fail),
      bumpAdStats: (counts) => store.bumpAdStats(counts, actor.name).catch(() => {}),
      // Pictures for ads: GIFs as they are (up to 4 MB), others shrunk to 480 px.
      uploadAdImage: async (file) => {
        try {
          const gif = file.type === 'image/gif';
          if (gif && file.size > 4 * 1024 * 1024) throw new Error('That GIF is over 4 MB.');
          const blob = gif ? file : (await preparePhoto(file)).thumb;
          return await store.uploadAdImage(actor.name, blob);
        } catch (e) {
          fail(e);
          return '';
        }
      },
      submitAd: (data) => store.submitAd(data, actor).catch(fail),
      placeAdOrder: (plan) => store.addAdOrder(plan, actor),
      deleteAdOrder: (id) => store.deleteAdOrder(id).catch(fail),
      // true once it's saved (the rules can refuse it: coins off, a bad price).
      addCoins: (tx) =>
        store.addCoinTx(tx).then(
          () => true,
          (e) => (fail(e), false),
        ),
      undoCoins: (tx) => store.deleteCoinTx(tx.id).catch(fail),
      withdrawAd: (sub) => store.updateAdSubmission(sub.id, { status: 'withdrawn' }).catch(fail),
      reviewAd: (sub, patch) => store.updateAdSubmission(sub.id, patch).catch(fail),
      deleteAdSubmission: (sub) => store.deleteAdSubmission(sub.id).catch(fail),
      createPart: (data) => store.createPart(data, actor).catch(fail),
      updatePart: (p, patch) => store.updatePart(p.id, patch, actor).catch(fail),
      deletePart: (p) => store.deletePart(p.id).catch(fail),
      // Robot wishlist (WishlistView).
      createWish: (fields) => store.createWish(fields, actor).catch(fail),
      updateWish: (w, patch) => store.updateWish(w.id, patch, actor).catch(fail),
      setWishStatus: (w, status, reason) => {
        const from = w.status || 'wished';
        const p = store.setWishStatus(w.id, status, reason, actor).catch(fail);
        if (from !== status) {
          const label = WISH_STATUSES.find((x) => x.id === status)?.label || status;
          undoable({ text: `${w.name || 'Wish'}: ${label}`, undo: () => store.setWishStatus(w.id, from, w.reason || '', actor).catch(fail) });
        }
        return p;
      },
      voteWish: (w, on) => store.voteWish(w.id, actor.name, on).catch(fail),
      deleteWish: (w) => store.deleteWish(w).catch(fail),
      uploadWishPhoto: async (file) => {
        try {
          return await store.uploadWishPhoto(await preparePhoto(file), actor);
        } catch (e) {
          fail(
            e?.code === 'storage/unauthorized'
              ? { message: 'Photo upload was blocked. The photo storage rules may need setting up (ask team management).' }
              : e?.message
                ? e
                : { message: 'That photo couldn’t be read. Try another one.' },
          );
          return null;
        }
      },
      deleteWishPhoto: (photo) => store.deleteWishPhoto(photo).catch((e) => console.warn('wish photo', e)),
      addWishToParts: async (w) => {
        try {
          await store.addWishToParts(w, actor);
          setToast({ text: `Added “${w.name}” to Parts as Needed.`, action: { label: 'Open Parts', run: () => showPartsRef.current('', w.name) } });
        } catch (e) {
          fail(e);
        }
      },
      // { start, mine, now, wishes } → true once saved; false keeps the editor open.
      saveWishCategories: async (change) => {
        try {
          const { full } = await store.saveWishCategories(change, actor);
          if (full) setToast({ text: `Someone else added a category while you were editing, and there’s only room for ${WISH_LIMITS.cats}. Delete one, then save again.`, stays: true });
          return !full;
        } catch (e) {
          fail(e);
          return false;
        }
      },
      createChecklist: (data) => store.createChecklist(data, actor).catch(fail),
      addResource: (data) => store.addResource(data, actor).catch(fail),
      updateResource: (id, patch) => store.updateResource(id, patch, actor).catch(fail),
      deleteResource: (id) => store.deleteResource(id).catch(fail),
      saveDiagram: (data) => store.saveDiagram('electrical', data, actor),
      renameChecklist: (list, title) => store.renameChecklist(list.id, title).catch(fail),
      setChecklistItem: (list, item) => store.setChecklistItem(list.id, item).catch(fail),
      deleteChecklist: (list) => store.deleteChecklist(list.id).catch(fail),
      createRun: (data) => store.createRun(data, actor).catch(fail),
      // Judge interview practice and the outreach log (4.0, functions/ftc.js).
      // ftcTools answers { error } when it didn't go through.
      subscribeJudging: (cb) => store.subscribeJudging(cb, quiet('judging')),
      subscribeOutreach: (cb) => store.subscribeOutreach(cb, quiet('outreach')),
      ftcTools: (action, data) => store.ftcTools(action, data, actor).catch((e) => ({ error: e?.message || 'That didn’t go through.' })),
      uploadOutreachPhoto: async (file) => {
        try {
          return await store.uploadOutreachPhoto(await preparePhoto(file), actor);
        } catch (e) {
          fail(
            e?.code === 'storage/unauthorized'
              ? { message: 'Photo upload was blocked. The photo storage rules may need setting up (ask team management).' }
              : e?.message
                ? e
                : { message: 'That photo couldn’t be read. Try another one.' },
          );
          return null;
        }
      },
      deleteOutreachPhoto: (photo) => store.deleteOutreachPhoto(photo).catch((e) => console.warn('outreach photo', e)),
      // signal (4.0): stops it.
      uploadRobotVersion: (file, meta, onProgress, signal) =>
        store.uploadRobotVersion(file, meta, actor, onProgress, signal).catch((e) => {
          if (signal?.aborted) return false;
          fail(
            e?.code === 'storage/unauthorized'
              ? { message: 'Upload was blocked. The Storage rules may need updating (ask team management).' }
              : e,
          );
          return false;
        }),
      // true once it's done, false when it was turned down (and it said so).
      deleteRobotVersion: (v, pins, layouts) => ok(store.deleteRobotVersion(v, pins, layouts)),
      createRobotPin: (data, id) => ok((async () => store.createRobotPin(data, actor, id))()),
      putBackRobotPin: (pin) => store.putBackRobotPin(pin).catch(fail),
      putBackRobotLayout: (layout) => store.putBackRobotLayout(layout).catch(fail),
      // A suggestion's drawing: made small, and up with the robot photos, then
      // onto the suggestion (these throw, and the page offers to try again).
      uploadRobotDrawing: async (file) => store.uploadScoutPhoto(await preparePhoto(file), actor),
      putRobotDrawing: (id, photo) => store.updateRobotPin(id, { photo }),
      updateRobotPin: (id, patch) => store.updateRobotPin(id, patch).catch(fail),
      deleteRobotPin: (id) => ok(store.deleteRobotPin(id)),
      saveRobotLayout: (data) => ok((async () => store.saveRobotLayout(data, actor))()),
      deleteRobotLayout: (id) => store.deleteRobotLayout(id).catch(fail),
      ping: () => store.ping(),
      // Casino reports (Disputes.jsx).
      dispute: (req) => store.dispute(req, actor).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      // The Parts Empire board's names (functions/index.js empireBoard): get, save, reset.
      empireBoard: (req) => store.empireBoard(req, actor).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      // balanceOf: demo mode checks the ceiling (1,000,000) on a refund the way the server does.
      disputeDecide: (req) => store.disputeDecide(req, actor, { balanceOf: (n) => cmdData.current.wallet(n).balance }).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      disputeRefundAll: (req) => store.disputeRefundAll(req, actor, { balanceOf: (n) => cmdData.current.wallet(n).balance }).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      // The owner's Refund / Take back on a game card (CardActions.jsx, and coin history's Reverse).
      ownerRefund: (req) => store.ownerRefund(req, actor, { balanceOf: (n) => cmdData.current.wallet(n).balance, historyOf: (n) => cmdData.current.history(n) }).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      // Gambling buddy (CoinStats.jsx, functions/buddy.js).
      buddy: (req) =>
        store.buddy
          ? store.buddy(req, actor, { roster: cmdData.current.roster }).catch((e) => ({ note: noteFor(e, 'That didn’t go through') }))
          : Promise.resolve({ note: { title: 'Not available yet.', body: '' } }),
      // Loans (Loans.jsx, functions/loans.js): fn is loanRequest, loanRespond, loanRepay or loanManage.
      loan: (fn, req) =>
        store
          .loan(fn, req, actor, { balanceOf: (n) => cmdData.current.wallet(n).balance, roster: cmdData.current.roster })
          .then((r) => (coinSync.current?.noteServer(r?.balance), r))
          .catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      play: (req) => {
        const sent = Date.now();
        const answer = store
          .play(req, actor, {
            balanceOf: (n) => cmdData.current.wallet(n).balance,
            roster: cmdData.current.roster,
            subteamsOf: (n) => cmdData.current.team?.subteamsOf?.(n) || [],
          })
          .then((r) => (setServerSkew(r?.serverNow, sent), coinSync.current?.noteServer(r?.balance), r))
          .catch((e) => ({ note: noteFor(e, 'Trotbot couldn’t do that') }));
        // The coins on screen wait for the spin, the roll or the cards (src/reveals.js).
        if (req.action === 'run') return reveals.holdCoins(req.game, answer);
        if (req.action === 'move' && !['peek', 'warm', 'sync'].includes(req.move)) return reveals.holdCoins('', answer, req.msgId);
        return answer;
      },
      // The Arcade's Share (functions/arcadeShare.js): a card in the Lounge, a channel or a DM.
      arcadeShare: (req) =>
        (store.arcadeShare ? store.arcadeShare(req, actor) : Promise.resolve({ note: { title: 'Not available yet.', body: '' } })).catch((e) => ({
          note: noteFor(e, 'That didn’t go through'),
        })),
      // The Lab log page's server calls (functions/labLogTools.js): a log's
      // reactions message, and team management's nudge.
      labLogTools: (req) =>
        (store.labLogTools ? store.labLogTools(req, actor) : Promise.resolve({ note: { title: 'Not available yet.', body: '' } })).catch((e) => ({
          note: noteFor(e, 'That didn’t go through'),
        })),
      // Kudos (4.0, functions/kudos.js): { action: 'send', to, text } or { action: 'remove', id }.
      kudos: (req) =>
        (store.kudos ? store.kudos(req, actor) : Promise.resolve({ note: { title: 'Not available yet.', body: '' } })).catch((e) => ({
          note: noteFor(e, 'That didn’t go through'),
        })),
      // The Arcade's games still going, even ones older than the chat's last page.
      subscribeLiveGames: (cb) => (store.subscribeLiveGames ? store.subscribeLiveGames(cb, () => {}) : () => {}),
      // What the server counts for someone (Coins screen: Compare with the server).
      coinCheck: (name) => store.coinCheck({ name }, actor, { walletOf: (n) => coinSync.current?.walletOf(n) }),
      // Tetris and Minesweeper: the funGame function starts and checks each game.
      funGame: (req) =>
        store
          .funGame(req, actor, { balanceOf: (n) => cmdData.current.wallet(n).balance, roster: cmdData.current.roster })
          .then((r) => (setServerSkew(r?.serverNow), r))
          // failed: it never got an answer (a Minesweeper tournament tap is sent again).
          .catch((e) => ({ note: noteFor(e, 'Trotbot couldn’t do that'), failed: true })),
      submitTournamentScore: (req) =>
        store.submitTournamentScore(req, actor).catch((e) => ({ note: noteFor(e, 'That score didn’t go in') })),
      // Tournaments come from the market (store.subscribeTournaments).
      subscribeTournaments: (cb) => (store.subscribeTournaments ? store.subscribeTournaments(cb) : () => {}),
      setRaceLive: (race, data) => store.setRaceLive(race, data, actor).catch(() => {}),
      subscribeRaceLive: (race, cb) => store.subscribeRaceLive(race, cb),
      wallet: (name) => cmdData.current.wallet(name),
      // Before someone else's coins: loads the whole ledger (once a visit);
      // false if it can't (offline, or too slow).
      everyoneCoins: () => cmdData.current.everyoneCoins?.(),
      richest: () => cmdData.current.richest(),
      lottery: () => cmdData.current.lottery,
      // Gifts and ad prizes go through the play function, which checks the balance and today's limits.
      // key: the same for a second send of the same /give, so it can't pay twice.
      gift: (to, amount, note, key) => api.play({ action: 'gift', to, amount, note: note || '', ...(key && { key }) }),
      // A /give to a group (src/groups.js): the server works out who's in it.
      giftGroup: (group, amount, key) => api.play({ action: 'gift', group, amount, note: '', key }),
      whois: (name) => cmdData.current.whois(name),
      // For the team commands (/task, /shift, /match…).
      team: () => cmdData.current.team,
      countdown: () => cmdData.current.countdown(),
      addReminder: (r) => store.addReminder(r, actor),
      sendMessage: (conv, data, photoFiles) => {
        botHook.current?.(conv, data?.text);
        store.setPresence(actor, { typing: '', typingAt: 0 }).catch(() => {});
        typingSent.current = 0;
        // A message without a picture shows at once and the box clears at
        // once; the save goes on behind it. If it's refused, it comes back
        // off the screen, the error shows and the text goes back in the box.
        if (!photoFiles && store.newMessageId) {
          const id = store.newMessageId(conv);
          const at = Date.now();
          const msg = { text: '', mentions: [], taskIds: [], replyTo: null, photo: null, reactions: {}, ...data, id, by: actor.name, byUid: actor.uid, at };
          setSentNow((p) => ({ ...p, [conv]: [...(p[conv] || []), msg] }));
          const refused = (e) => {
            setSentNow((p) => ({ ...p, [conv]: (p[conv] || []).filter((m) => m.id !== id) }));
            // After the Composer has cleared the box (a refusal can come back at once).
            setTimeout(() => restoreDraft(conv, data?.text), 0);
            fail(e);
          };
          store.sendMessage(conv, data, actor, null, { onError: refused, id, at }).catch(refused);
          return Promise.resolve();
        }
        // Done once it's on screen (pending); a refusal after that still says so.
        // false: it didn't go (say, a photo with no connection), so the box keeps it.
        return store.sendMessage(conv, data, actor, photoFiles, { onError: fail }).catch((e) => (fail(e), false));
      },
      // "Typing…": at most one write every 3 seconds.
      typing: (conv) => {
        if (Date.now() - typingSent.current < 3000) return;
        typingSent.current = Date.now();
        store.setPresence(actor, { typing: conv, typingAt: Date.now(), at: Date.now() }).catch(() => {});
      },
      vote: (conv, msg, optionId, on) => store.vote(conv, msg, optionId, actor, on, rename).catch(fail),
      // A whole vote at once (pick-N polls, the required-poll screen): true once saved.
      votePicks: (conv, msg, ids, text) => ok(store.votePicks(conv, msg, ids, actor, rename, text === undefined ? undefined : String(text).trim().slice(0, 1000))),
      answerPoll: (conv, msg, text) => store.answerPoll(conv, msg, text.trim().slice(0, 1000), actor).catch(fail),
      pin: (conv, id, on) =>
        store.pin(conv, id, on, actor).then(
          () => undoable({ text: on ? 'Message pinned' : 'Message unpinned', undo: () => store.pin(conv, id, !on, actor).catch(fail) }),
          fail,
        ),
      subscribePins: (conv, cb) => store.subscribePins(conv, cb, fail),
      hidePreview: (conv, id, preview) =>
        store.hidePreview(conv, id).then(
          () => preview && undoable({ text: 'Link preview hidden', undo: () => store.hidePreview(conv, id, preview).catch(fail) }),
          fail,
        ),
      recentMessages: (conv, count) =>
        store.recentMessages(conv, count).catch((e) => {
          console.warn('search', conv, e);
          return [];
        }),
      saveChannel: (id, data) =>
        (privateDocs.some((d) => d.id === id) ? store.savePrivateChannel(id, data, actor) : store.saveChannel(id, data, actor)).catch(fail),
      // Channel requests (functions/channels.js): these answer { error } so the dialog says what's wrong.
      requestChannel: (data) => store.requestChannel(data, actor).then(() => ({}), (e) => ({ error: e?.message || 'That didn’t go through.' })),
      cancelChannelRequest: (id) => store.cancelChannelRequest(id, actor).catch(fail),
      decideChannelRequest: (id, decision) => store.decideChannelRequest(id, decision, actor).catch((e) => ({ error: e?.message || 'That didn’t go through.' })),
      openDm: (names, name) => store.openDm(names, actor, name).catch((e) => (fail(e), null)),
      saveProfile: (name, patch) => store.saveProfile(name, patch).catch(fail),
      uploadAvatar: (name, blob, oldPath) => store.uploadAvatar(name, blob, oldPath).catch(fail),
      // Removing a picture or banner can be undone: the file is only deleted once
      // the Undo toast goes away (if the app closes first, the file just stays).
      removeAvatar: async (name, photo) => {
        await store.removeAvatar(name).catch(fail);
        undoable({
          text: 'Picture removed',
          undo: () => store.saveProfile(name, { photo }).catch(fail),
          gone: () => photo?.path && store.deleteProfileFile(photo.path),
        });
      },
      addEmoji: (name, file) => store.addEmoji(name, file, actor),
      deleteEmoji: (e) => store.deleteEmoji(e).catch(fail),
      addSticker: (name, file) => store.addSticker(name, file, actor),
      deleteSticker: (st) => store.deleteSticker(st).catch(fail),
      superReact: (conv, id, emoji, on) => store.superReact(conv, id, emoji, actor, on).catch(fail),
      uploadChatFile: (conv, file, onProgress) =>
        store.uploadChatFile(conv, file, onProgress).catch((e) => {
          fail(e?.code === 'storage/unauthorized' ? { message: "Couldn't upload that file (25 MB max)." } : e);
          return null;
        }),
      uploadBanner: (name, blob, oldPath) => store.uploadBanner(name, blob, oldPath),
      removeBanner: async (name, banner) => {
        await store.removeBanner(name).catch(fail);
        undoable({
          text: 'Banner removed',
          undo: () => store.saveProfile(name, { banner }).catch(fail),
          gone: () => banner?.path && store.deleteProfileFile(banner.path),
        });
      },
      uploadEffectImage: (name, file, oldPath) => store.uploadEffectImage(name, file, oldPath),
      startShifts: (people, start, extra = {}) => store.startShifts(people, start, extra, actor).catch(fail),
      // An auto shift never ends past its planned end, and a shift the server
      // already ended keeps its end (shared/autoshift.js endFor).
      updateShift: (id, patch) => {
        const was = liveShifts.current.find((x) => x.id === id);
        let p = patch;
        if (was && patch.end != null) {
          if (was.end != null) {
            const { end: _end, ...rest } = patch;
            p = rest;
            if (!Object.keys(rest).length) return Promise.resolve();
          } else p = { ...patch, end: endFor(was, patch.end) };
        }
        return store.updateShift(id, p, actor).catch(fail);
      },
      labLocation: (req) => store.labLocation(req, actor),
      deleteShift: (id) => store.deleteShift(id).catch(fail),
      // Changes to finished shifts (each one recorded) and asking for longer or
      // missed ones. `shift` is the shift as saved. Each resolves true when saved.
      editShift: (shift, patch, kind) => ok(store.editShift(shift, patch, kind, actor)),
      removeShift: (shift) => ok(store.removeShift(shift, actor)),
      addShift: (data) => ok(store.addShift(data, actor)),
      requestShift: (req) => ok(store.requestShift(req, actor)),
      cancelShiftRequest: (id) => ok(store.cancelShiftRequest(id)),
      decideShiftRequest: (req, approve, shift) => ok(store.decideShiftRequest(req, approve, shift, actor)),
      restoreCheckin: (c) => store.restoreCheckin(c).catch(fail),
      addShiftPlans: (list) => store.addShiftPlans(list, actor).catch(fail),
      addCheckin: (data) => store.addCheckin(data, actor).catch(fail),
      answerCheckin: (id, answer) => store.answerCheckin(id, actor.name, answer).catch(fail),
      deleteCheckin: (id) => store.deleteCheckin(id).catch(fail),
      setCheckinOff: (id, slot, reason) => store.setCheckinOff(id, slot, reason).catch(fail),
      rsvpShiftPlan: (id, answer, oldKeys) => store.rsvpShiftPlan(id, actor.name, answer, oldKeys).catch(fail),
      deleteShiftPlans: (ids) => store.deleteShiftPlans(ids).catch(fail),
      addRequest: (text, kind) =>
        store.addRequest(text, actor, kind).then(
          () => true,
          (e) => {
            fail(e);
            return false;
          },
        ),
      // /request <idea>: the same request, answering its id (for the chat card), or false.
      addIdea: (text) =>
        store.addRequest(text, actor).then(
          (id) => id || true,
          (e) => {
            fail(e);
            return false;
          },
        ),
      // /request @person amount (functions/coinRequests.js): ask, pay, decline, cancel.
      coinRequest: (req) =>
        Promise.resolve(
          store.coinRequest(req, actor, {
            balanceOf: (n) => cmdData.current.wallet(n).balance,
            roster: cmdData.current.roster,
            // Demo only: who's in a subteam (the server reads its own).
            subteamsOf: (n) => cmdData.current.team?.subteamsOf?.(n) || [],
          }),
        )
          .then((r) => (coinSync.current?.noteServer(r?.balance), r))
          .catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      openAsk: (ask) => setAskForm(ask),
      updateRequest: (id, patch) => store.updateRequest(id, patch, actor).catch(fail),
      saveNote: (about, text) => store.saveNote(actor.name, about, text).catch(fail),
      voteRequest: (id, vote) => store.voteRequest(id, actor.name, vote).catch(fail),
      deleteRequest: (id, shot) => store.deleteRequest(id, shot).catch(fail),
      // 4.0's Feedback: a type, area tags and (for a Bug) a screenshot with the text.
      addFeedback: ({ text, ...rest }) =>
        store.addRequest(text, actor, '', feedbackFields(rest)).then(
          () => true,
          (e) => {
            fail(e);
            return false;
          },
        ),
      uploadFeedbackPhoto: async (file) => {
        try {
          return await store.uploadFeedbackPhoto(await preparePhoto(file), actor);
        } catch (e) {
          fail(e?.message ? e : { message: 'That photo couldn’t be read. Try another one.' });
          return null;
        }
      },
      // false: refused, so the Composer keeps the edit in the box.
      editMessage: (channel, id, patch) =>
        Promise.resolve(store.editMessage(channel, id, patch)).then(
          () => true,
          (e) => (fail(e), false),
        ),
      uploadChatGif: (channel, file) => store.uploadChatGif(channel, file).catch((e) => (fail(e), null)),
      deleteMessage: (channel, m) => store.deleteMessage(channel, m).catch(fail),
      deleteMessages: (channel, msgs, hard) => store.deleteMessages(channel, msgs, hard).catch(fail),
      react: (channel, id, emoji, on) => store.react(channel, id, emoji, actor, on).catch(fail),
      removeReaction: (channel, id, emoji) => store.removeReaction(channel, id, emoji).catch(fail),
      removeSuperReaction: (channel, id, emoji) => store.removeSuperReaction(channel, id, emoji).catch(fail),
      subscribeSince: (channel, at, cb) => store.subscribeSince(channel, at, cb, quiet('chat')),
      subscribeMessage: (channel, id, cb) => store.subscribeMessage(channel, id, cb, quiet('chat')),
      // null: it didn't load (an empty page is the start of the chat). byItself:
      // nobody tapped anything, so no message pops up (the Lounge says it).
      loadOlderMessages: async (channel, beforeAt, { byItself = false } = {}) => {
        try {
          const rows = await store.loadOlderMessages(channel, beforeAt, CHAT_PAGE);
          // Read offline from this device: messages can be missing between
          // these and the ones on screen, and nothing would fill them in later.
          if (rows.partial) throw new Error('offline: only what this device has');
          return rows;
        } catch (e) {
          console.warn('older messages', e);
          if (!byItself) fail(e?.code === 'permission-denied' ? e : { message: 'Older messages didn’t load. Check your connection, then try again.' });
          return null;
        }
      },
      updateRun: (r, patch) => store.updateRun(r.id, patch, actor).catch(fail),
      deleteRun: (r) => store.deleteRun(r.id).catch(fail),
      // Competition matches. Not awaited by the pit screen: offline, a write
      // shows at once and reaches the server when the Wi-Fi comes back.
      saveMatch: (m, oldId) => store.saveMatch(m, actor, oldId).catch(fail),
      deleteMatch: (m) => store.deleteMatch(m.id).catch(fail),
      // Our score: on the match, and as a run in the match log.
      logMatchScore: (match, { auto, teleop, endgame, scored, result, drivers, roles }) => {
        const run = {
          date: teamDay(match.time || Date.now()),
          type: 'match',
          matchNumber: match.label,
          result,
          drivers,
          ...(roles ? { roles } : {}),
          auto,
          teleop,
          endgame,
          scored,
          matchId: match.id,
          event: match.event || '',
        };
        const ours = { auto, teleop, endgame, scored, total: auto + teleop + endgame, runId: match.ours?.runId || null, by: actor.name, at: Date.now() };
        return store.logMatchScore(match.id, run, ours, result, actor).catch(fail);
      },
      setChecklistQueue: (list, queue) => store.setChecklistQueue(list.id, queue).catch(fail),
      // Robot batteries. Not awaited on the pit screen: offline, a change
      // shows at once and reaches the server when the Wi-Fi is back.
      // Both offer Undo, which puts back each changed battery's fields as they were.
      setBatteryStatus: (b, status) => changeBatteriesUndo([{ id: b.id, patch: statusPatch(b, status, { by: actor.name }) }], `Battery ${b.label}: ${batteryStatusLabel(status)}`),
      // Put one on the robot for a match; whatever was on it goes to "Needs charging".
      putBatteryOn: (b, match) => changeBatteriesUndo(putOnRobot(batteriesRef.current, b.id, { by: actor.name, match }), `Battery ${b.label} is on the robot`),
      addBattery: (data) => {
        const list = batteriesRef.current;
        if (hasLabel(list, data.label)) return fail({ message: `There’s already a battery ${data.label}.` });
        const order = Math.max(0, ...list.map((b) => b.order || 0)) + 1;
        return store.addBattery(newBattery(data, actor.name, Date.now(), order)).catch(fail);
      },
      editBattery: (b, patch) => store.updateBattery(b.id, patch).catch(fail),
      // Retire (or bring back) a battery.
      retireBattery: (b, on) => store.changeBatteries([{ id: b.id, patch: statusPatch(b, on ? 'retired' : 'needs', { by: actor.name }) }]).catch(fail),
      deleteBattery: (b) => store.deleteBattery(b.id).catch(fail),
      // Lab logs from a day on, for the notebook export (the page itself reads the last 30 days).
      // Export: cb(logs, partial), partial while it's only what this device has saved.
      subscribeLabLogs: (since, cb, onError) => store.subscribeLabLogs(since, cb, onError, true),
      // A tick on the pit's "before queueing" list counts for this round only.
      tickQueueItem: (list, item, done, round) =>
        store
          .patchChecklistItems(list.id, {
            [item.id]: { done, doneBy: done ? actor.name : '', doneAt: done ? Date.now() : null, doneRound: done ? round : '' },
          })
          .catch(fail),
      // The caller shows what came back (or went wrong) next to the button.
      ftcEvents: (req) => store.ftcEvents(req),
      // Scouting (the Scout page). Not awaited by the page: offline, a write
      // shows at once and reaches the server when the Wi-Fi comes back.
      subscribeScoutTeams: (cb) => store.subscribeScoutTeams(cb, quiet('scout teams')),
      subscribeEventMatches: (event, cb) => store.subscribeEventMatches(event, cb, quiet('event matches')),
      subscribeTeamStats: (number, cb) => store.subscribeTeamStats(number, cb, quiet('team stats')),
      subscribeTeamStatsIndex: (season, cb) => store.subscribeTeamStatsIndex(season, cb, quiet('team stats')),
      refreshTeamStats: (req) => store.refreshTeamStats(req),
      subscribeScoutEntries: (cb) => store.subscribeScoutEntries(cb, quiet('scout entries')),
      subscribeScoutPicks: (cb) => store.subscribeScoutPicks(cb, quiet('scout picks')),
      saveScoutTeam: (t) => store.saveScoutTeam(t, actor).catch(fail),
      deleteScoutTeam: (n) => store.deleteScoutTeam(n).catch(fail),
      saveScoutNotes: (n, notes) => store.saveScoutNotes(n, notes, actor).catch(fail),
      createScoutEntry: (e) => store.createScoutEntry(e, actor).catch(fail),
      updateScoutEntry: (id, patch) => store.updateScoutEntry(id, patch, actor).catch(fail),
      deleteScoutEntry: (id) => store.deleteScoutEntry(id).catch(fail),
      saveScoutPicks: (patch) => store.saveScoutPicks(patch, actor).catch(fail),
      // Scout 2.0 (4.0): match details, pit scouts and their photos, a
      // partner site's entries, and the owner's partner keys.
      subscribeScoutData: (cb) => store.subscribeScoutData(cb, quiet('scout data')),
      subscribeScoutImports: (cb) => store.subscribeScoutImports(cb, quiet('scout imports')),
      // (These answer true, or false after saying it didn't save.)
      createScoutMatch: (entry, detail) => saved(() => store.createScoutMatch(entry, detail, actor)),
      updateScoutMatch: (id, patch, detail, prev) => saved(() => store.updateScoutMatch(id, patch, detail, prev, actor)),
      deleteScoutMatch: (id, hasDetail) => store.deleteScoutMatch(id, hasDetail).catch(fail),
      // Who's watching a robot: nice to know, never worth an error message.
      saveScoutClaim: (c) => store.saveScoutClaim?.(c, actor)?.catch((e) => console.warn('scout claim', e)),
      clearScoutClaim: () => store.clearScoutClaim?.(actor)?.catch((e) => console.warn('scout claim', e)),
      createScoutPit: (id, data) => saved(() => store.createScoutPit(id, data, actor)),
      updateScoutPit: (id, patch) => saved(() => store.updateScoutPit(id, patch)),
      // true once it's gone.
      deleteScoutPit: (id) => ok(store.deleteScoutData(id)),
      // A robot photo: made small, kept on the device, and sent when it can
      // be (scout/photoQueue.js, which tries again when this throws).
      prepareScoutPhoto: (file) => preparePhoto(file).catch((e) => fail(e?.message ? e : { message: 'That photo couldn’t be read. Try another one.' })),
      sendScoutPhoto: (photo) => store.uploadScoutPhoto(photo, actor),
      // 'in' once the server has it there, 'gone' when that pit scout was
      // deleted (the rules answer "no permission" for one that isn't there).
      addScoutPitPhoto: async (id, photo) => {
        try {
          await store.updateScoutPit(id, { add: [photo] });
          return actor.preview ? '' : 'in';
        } catch (e) {
          if (/not-found|permission-denied/.test(e?.code || '') && !(await store.getScoutPit(id))) return 'gone';
          throw e;
        }
      },
      takeScoutPitPhoto: (id, photo) => store.updateScoutPit(id, { take: [photo] }).catch((e) => console.warn('scout photo', e)),
      // A team's pit scouts as the server has them now.
      scoutPitsNow: (team) => store.getScoutPits(team),
      tell: (text) => setToast({ text, stays: true }),
      deleteScoutPhoto: (photo) => store.deleteScoutPhoto(photo).catch((e) => console.warn('scout photo', e)),
      // { error } when it didn't go through (shown in the Partner apps sheet).
      scoutPartners: (action, data) => store.scoutPartners(action, data, actor).catch((e) => ({ error: e?.message || 'That didn’t go through.' })),
      // Team life (functions/life.js): the server decides and pays; these only ask.
      claimBingo: (req) => store.claimBingo(req || {}, actor),
      predict: (req) => store.predict(req, actor).catch((e) => ({ error: e?.message || 'That didn’t work.' })),
      recap: (req) => store.recap(req, actor),
      // Team events (functions/petevents.js): refresh the sums, mark a reward
      // seen, and (team management) create, edit or end an event. Answers
      // { ok } or { note }; a failed call comes back as a note.
      petEvent: (req) => Promise.resolve(store.petEvent(req, actor)).catch((e) => ({ note: noteFor(e, 'That didn’t go through') })),
      // Learn (functions/learn.js): these throw, and the game shows the error.
      quizNext: (req) => store.quizNext(req, actor),
      quizAnswer: (req) => store.quizAnswer(req, actor),
      quizProgress: () => store.quizProgress(actor),
      quizReport: (req) => store.quizReport(req, actor),
      autoRun: (req) => store.autoRun(req, actor),
      subscribeQuizReports: (cb) => store.subscribeQuizReports(cb),
      handleQuizReport: (id, status) => store.handleQuizReport(id, status, actor).catch(fail),
      // Checklists 3.3: moves, sections, people, photos, runs, pins (checklistApi.js).
      ...checklistApi({
        store,
        actor,
        fail,
        toast: setToast,
        lists: checklistsRef,
        createTask: (data) => apiRef.current.create(data),
        pins: pinsRef,
        savePins: (ids) => store.saveProfile(actor.name, { pinnedChecklists: ids }).catch(fail),
      }),
    }),
    [store, actor, fail, ok, quiet, setFilters, renames, rename, privateDocs, saved],
  );
  // Robot photos from the pits that hadn't gone up when the app was last
  // closed (scout/photoQueue.js): they go now. Only loaded when there are any.
  useEffect(() => {
    if (actor.preview) return; // look only: nothing would be sent
    let some = false;
    try {
      some = localStorage.getItem('scout-photos-waiting') === '1';
    } catch {
      /* storage unavailable: nothing was kept either */
    }
    if (some) import('./scout/photoQueue.js').then((q) => q.startPhotos(api, actor.name), (e) => console.warn('scout photos', e));
  }, [api, actor.name, actor.preview]);
  const setNotifyLevel = useCallback((c, v) => api.saveProfile(actor.name, { notify: { [c.key]: v } }), [api, actor.name]);
  // 4.0's chat list: your own pins and hides ({ [conv key]: 'pin' | 'hide' |
  // 'keep' }), saved on your profile so every device agrees.
  const chatPrefs = useMemo(() => profiles.get(actor.name)?.chatList || {}, [profiles, actor.name]);
  const setChatPref = useCallback(
    (key, v) => api.saveProfile(actor.name, { chatList: { ...(profiles.get(actor.name)?.chatList || {}), [key]: v || '' } }),
    [api, actor.name, profiles],
  );
  const apiRef = useRef(api);
  apiRef.current = api;

  // Kudos (4.0, Kudos.jsx): one line about what a teammate did, on their
  // profile. Not even read without 4.0; no coins anywhere.
  const [kudosList, setKudosList] = useState([]);
  useEffect(() => (four && store.subscribeKudos ? store.subscribeKudos(setKudosList, (e) => console.warn('kudos', e)) : setKudosList([])), [store, four]);
  const [kudosTo, setKudosTo] = useState(null);
  // A kudos notification: your profile, at the Kudos section.
  const [kudosFocus, setKudosFocus] = useState(null);
  const kudos = useMemo(
    () =>
      four
        ? {
            list: kudosList,
            focus: kudosFocus,
            give: (name) => name !== actor.name && setKudosTo(name),
            // The profile card's short version: the full profile, at Kudos.
            show: (name) => {
              openFrom('full', name, () => setProfileFor(name));
              setProfileFor(null);
              setKudosFocus({ name, at: Date.now() });
              setFullProfileFor(name);
            },
            remove: async (k) => {
              const r = await api.kudos({ action: 'remove', id: k.id });
              setToast(r?.note ? problem(r.note.title) : { text: 'Kudos removed' });
            },
          }
        : null,
    [four, kudosList, kudosFocus, actor.name, api, openFrom],
  );
  const kudosOpen = useRef(() => {});
  kudosOpen.current = () => {
    if (!four) return;
    setProfileFor(null);
    setKudosFocus({ name: actor.name, at: Date.now() });
    setFullProfileFor(actor.name);
  };

  const filtered = useMemo(
    () => (tasks || []).filter((t) => matchesFilters(t, filters, actor.name, view)),
    [tasks, filters, actor.name, view],
  );

  // 4.0's easier Tasks (TaskList.jsx): the circle (one tap = Done, with
  // Undo), quick add, and what Mine, Team, Today and milestones share.
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const circle = useCircle(api.update, tasksRef);
  const mySubteam = peopleInfo.get(actor.name)?.subteams?.[0] || '';
  const allRenames = renames;
  const taskKit = useMemo(
    () => ({
      me: actor.name,
      today,
      weekStart: teamMidnight(weekMonday(compDay)),
      renames: allRenames,
      recent: circle.recent,
      finish: circle.finish,
      undo: circle.undo,
      canSwipe: phone,
      // Quick add: { title, assignees, dueDate, subteam } → saved as To Do.
      add: (data) => api.create({ status: 'todo', priority: 'medium', ...data }, { quiet: true }).then((id) => !!id),
      more: (data) => setNewTask({ status: 'todo', ...data }),
      // Mine's "Open team tasks": put yourself on one nobody has. If someone
      // got there first it's theirs: the row says who as soon as it's in.
      take: (t) => api.take(t),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actor.name, today, compDay, allRenames, circle.recent, phone, api],
  );
  // Make a task from where the work came up (the lab log, a scouting note, a
  // wish, 4.0): yours unless it says, your subteam, To Do; a toast says so
  // and opens it.
  const makeTaskFrom = useCallback(
    async (data, { toast = true } = {}) => {
      const id = await api.create({ status: 'todo', priority: 'medium', assignees: [actor.name], subteam: mySubteam, ...data }, { quiet: true });
      if (id && toast) setToast({ text: `Task added: ${data.title}`, action: { label: 'Open', run: () => setOpenId(id) } });
      return id || null;
    },
    [api, actor.name, mySubteam],
  );
  const listFilter = useMemo(() => {
    const qq = (listFilters.q || '').trim().toLowerCase();
    return (t) =>
      (!qq || `${t.title} ${t.description} ${t.subteam} ${(t.assignees || []).join(' ')}`.toLowerCase().includes(qq)) &&
      (!listFilters.subteam || t.subteam === listFilters.subteam) &&
      (!listFilters.priority || t.priority === listFilters.priority) &&
      (!listFilters.person || tasksTab !== 'team' || (listFilters.person === '__none' ? !(t.assignees || []).length : (t.assignees || []).includes(listFilters.person)));
  }, [listFilters, tasksTab]);
  // Team management's Monday plan card on Today (the week's first three team days, until planned or set aside).
  const [planHandled, setPlanHandled] = useLocalStorage('week-plan-handled', '');
  // Team management: a milestone suggested from the next competition (Milestones, and a nudge on Tasks).
  const [msSkip, setMsSkip] = useLocalStorage('ms-suggest-skip', []);
  const msSuggestion = useMemo(
    () => (four && actor.admin ? suggestMilestone({ competitions, milestones, today: compDay, skip: Array.isArray(msSkip) ? msSkip : [] }) : null),
    [four, actor.admin, competitions, milestones, compDay, msSkip],
  );

  // The dot on the Milestones tab says there's a suggestion you haven't seen:
  // looking at Milestones clears it (it's about the competition it's for).
  const [msSeen, setMsSeen] = useLocalStorage('ms-suggest-seen', '');
  const msSuggestId = msSuggestion?.comp?.id || '';
  useEffect(() => {
    if (view === 'milestones' && msSuggestId && msSeen !== msSuggestId) setMsSeen(msSuggestId);
  }, [view, msSuggestId, msSeen, setMsSeen]);
  const msDot = !!msSuggestId && msSeen !== msSuggestId && view !== 'milestones';

  // The table's status buttons: counts under every filter except the
  // statuses themselves (those buttons are what pick the statuses).
  const counts = useMemo(() => {
    const c = Object.fromEntries(STATUSES.map((s) => [s.id, 0]));
    for (const t of tasks || []) if (matchesFilters(t, filters, actor.name, 'board')) c[t.status] = (c[t.status] || 0) + 1;
    return c;
  }, [tasks, filters, actor.name]);

  const openTask = tasks?.find((t) => t.id === openId) || null;

  // Seeing something clears its notifications: in the bell, and on the phone
  // (the notification-center entries this app showed).
  const [pageVisible, setPageVisible] = useState(document.visibilityState === 'visible');
  useEffect(() => {
    const onVis = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const seenTarget = useMemo(() => {
    if (!pageVisible) return [];
    const out = [];
    if (openId) out.push(`task:${openId}`);
    if (shownConv) out.push(`chat:${shownConv.key}`);
    if (view === 'board' || view === 'table') out.push('view:board');
    if (showRequests) out.push(...requests.map((r) => `requests:${r.id}`));
    // 4.0: the Shifts tab has your shift's card ("Still at the lab?" and "Tap to check in" are answered there).
    if (view === 'shifts') out.push('view:shifts', ...(four ? ['shift:end', 'shift:check'] : []));
    if (view === 'wishlist') out.push(...wishes.map((w) => `wish:${w.id}`));
    if (shiftPanel) out.push('shift:end', 'shift:check');
    return out;
  }, [pageVisible, openId, view, shownConv, showRequests, requests, shiftPanel, wishes, four]);
  useEffect(() => {
    if (!seenTarget.length) return;
    const ids = inbox.filter((n) => !n.read && seenTarget.includes(n.open)).map((n) => n.id);
    if (ids.length) store.markInboxRead(actor.name, ids).catch((e) => console.warn('inbox read', e));
    navigator.serviceWorker
      ?.getRegistration?.()
      .then((reg) => reg?.getNotifications?.())
      .then((list) => list?.forEach((n) => seenTarget.includes(n.data?.open) && n.close()))
      .catch(() => {});
  }, [seenTarget, inbox, store, actor.name]);
  // Read anywhere (on another device, or in the bell list): take its phone
  // notification off this device's lock screen too.
  const readOpens = useMemo(() => {
    const unreadOpen = new Set(inbox.filter((n) => !n.read).map((n) => n.open));
    return [...new Set(inbox.filter((n) => n.read && n.open && !unreadOpen.has(n.open)).map((n) => n.open))].join('|');
  }, [inbox]);
  useEffect(() => {
    if (!readOpens) return;
    const done = new Set(readOpens.split('|'));
    navigator.serviceWorker
      ?.getRegistration?.()
      .then((reg) => reg?.getNotifications?.())
      .then((list) => list?.forEach((n) => done.has(n.data?.open) && n.close()))
      .catch(() => {});
  }, [readOpens]);

  // This person's running shift, and starting one (with Undo for mis-taps).
  const myShift = useMemo(() => shifts.find((s) => !s.end && rename(s.person || '') === actor.name) || null, [shifts, rename, actor.name]);
  const liveMyShift = useRef(myShift);
  liveMyShift.current = myShift;
  // The lab location check (LabCheck.jsx, functions/autoshift.js): your
  // running shift's check (undefined while loading, null when not checked),
  // read once when it starts or when you open the app with it unchecked, and
  // again from "Check in at the lab" / Try again or the push.
  const locCheck = settings.locCheck || null;
  // Came with 4.0: no location asks without it (the server says off too).
  const locOn = !!(locCheck?.on && locCheck?.set) && !actor.preview && controls.v4;
  const myShiftId = myShift?.id || '';
  const [myLoc, setMyLoc] = useState(undefined);
  useEffect(() => {
    setMyLoc(undefined);
    if (!myShiftId || !locOn || !store.subscribeShiftLoc) return;
    return store.subscribeShiftLoc(myShiftId, setMyLoc);
  }, [store, myShiftId, locOn]);
  const [labChecking, setLabChecking] = useState(false);
  const labBusy = useRef(false);
  const labAsked = useRef(new Set());
  const wantLabCheck = useRef(false);
  const [labWant, setLabWant] = useState(0);
  const runLabCheck = useCallback(async () => {
    const s = liveMyShift.current;
    if (!s || labBusy.current) return;
    labBusy.current = true;
    setLabChecking(true);
    try {
      const where = await readLocation();
      const r = await store.labLocation({ action: 'check', shiftId: s.id, ...where }, actor);
      if (r?.ok === false && r.note) setToast(problem(r.note.title));
    } catch (e) {
      fail(e);
    } finally {
      labBusy.current = false;
      setLabChecking(false);
    }
  }, [store, actor, fail]);
  // The phone's own location prompt never shows by itself when the app opens:
  // until this app may read the location, a card says what it's for first
  // ("Allow location" asks the phone; LabCheck.jsx LocationAsk). Already
  // allowed (or blocked, so nothing would ask): it checks quietly.
  const [locAsk, setLocAsk] = useState(false);
  // "Not now" is good for one shift, across opens too (firstOpen.js locQuiet).
  const [locNotNow, setLocNotNow] = useLocalStorage(useMemo(() => myKey(LOC_LATER_KEY), [myKey]), null);
  const locNotNowRef = useRef(locNotNow);
  locNotNowRef.current = locNotNow;
  const locSaidLater = () => {
    setLocAsk(false);
    setLocNotNow(locLater(myShiftId));
  };
  const checkOrAsk = useCallback(
    async (tapped = false) => {
      if ((await locationPermission()) !== 'prompt') return runLabCheck();
      const later = locQuiet(locNotNowRef.current, liveMyShift.current?.id);
      if (!tapped && later.quiet) return setLocNotNow(later.saved);
      setLocAsk(true);
    },
    [runLabCheck, setLocNotNow],
  );
  useEffect(() => {
    if (!locOn || !myShiftId || myLoc === undefined) return;
    // Tapped "Tap to check in": check now unless it already found you at the lab.
    if (wantLabCheck.current) {
      wantLabCheck.current = false;
      labAsked.current.add(myShiftId);
      if (myLoc?.result !== 'here') checkOrAsk(true);
      return;
    }
    if (myLoc !== null || labAsked.current.has(myShiftId) || document.visibilityState !== 'visible') return;
    labAsked.current.add(myShiftId);
    checkOrAsk();
  }, [locOn, myShiftId, myLoc, checkOrAsk, labWant]);
  const labCheck = locOn && myShift ? { check: myLoc, checking: labChecking, onCheck: runLabCheck } : null;
  // Team management: every shift's check, for the badges.
  const [shiftLocs, setShiftLocs] = useState(null);
  useEffect(() => {
    if (!actor.admin || !locCheck?.set || !store.subscribeShiftLocs) return setShiftLocs(null);
    return store.subscribeShiftLocs((list) => setShiftLocs(new Map(list.map((d) => [d.shiftId || d.id, d]))), quiet('location checks'));
  }, [store, actor.admin, locCheck?.set, quiet]);
  const myOpenTasks = useMemo(
    () => (tasks || []).filter((t) => t.status !== 'done' && (t.assignees || []).includes(actor.name)),
    [tasks, actor.name],
  );
  // The lab log (labLog.js): the last 30 days of logs, and the form (opened
  // when you end a shift, to edit one, or for a shift that ended without one).
  const [rawLabLogs, setLabLogs] = useState(null);
  // Under current names (a log saved before a rename still counts as yours).
  const labLogs = useMemo(
    () =>
      rawLabLogs &&
      rawLabLogs.map((l) => {
        const out = l.person && rename(l.person) !== l.person ? { ...l, person: rename(l.person) } : l;
        return Array.isArray(l.workedWith) && l.workedWith.some((n) => rename(n) !== n) ? { ...out, workedWith: l.workedWith.map(rename) } : out;
      }),
    [rawLabLogs, rename],
  );
  // Back 30 days, and to the 1st of the month (the "this month" hours after you log).
  const [logsFrom] = useState(() => logsSince());
  useEffect(() => store.subscribeLabLogs(logsFrom, setLabLogs, loadFail('the lab log')), [store, loadFail, logsFrom]);
  // Logs saved on this visit count as written at once, so the form that asked
  // for one closes even before the saved log comes back from the server.
  const [justLogged, setJustLogged] = useState([]);
  const [labLog, setLabLog] = useState(null); // { mode: 'end' | 'edit', day, person, shift? }
  const [labPayoff, setLabPayoff] = useState(null); // { lines, ended } after you log
  const namedShifts = useMemo(() => shifts.map((s) => (s.person ? { ...s, person: rename(s.person) } : s)), [shifts, rename]);
  // Lab log (Controls): required, optional (ending a shift can skip it), or off.
  // Without 4.0: a missing log is asked with the full form, one day at a time.
  const owedLog = !four && !isDemo && labLogs && controls.labLog === 'required' ? missingLogDay(actor.name, namedShifts, [...labLogs, ...justLogged], logsFrom) : null;
  const owedDay = owedLog && !previewSkipped.includes(`lablog:${owedLog}`) ? owedLog : null;
  // 4.0: missed logs are one short list (QuickLog.jsx LabCatchUp), and the
  // shift that just ended waits on Today's card. Required: days before today
  // have to be caught up before using the app (one tap each with "Same as");
  // today's shift only asks on Today (and in a notification) until the day
  // is over. Optional: everything is just the Today card. Off: nothing.
  const logDay = dayOf(Date.now());
  const owedAll = useMemo(
    () => (four && labLogs && controls.labLog !== 'off' ? owedDays(actor.name, namedShifts, [...labLogs, ...justLogged], logsFrom) : []),
    [four, labLogs, controls.labLog, actor.name, namedShifts, justLogged, logsFrom],
  );
  // The demo never blocks on missed logs: a visitor trying the app has nothing to log (the Today card still offers it).
  const catchUpMust = controls.labLog === 'required' && !isDemo && !previewSkipped.includes('lablog:catchup') ? owedAll.filter((o) => o.day < logDay) : [];
  const cardOwed = controls.labLog === 'required' ? owedAll.filter((o) => o.day >= logDay) : owedAll;
  const [catchOpen, setCatchOpen] = useState(false);
  const [caughtUp, setCaughtUp] = useState([]); // rows logged while the list is open
  const [labToast, setLabToast] = useState(null); // { lines, ended } (4.0's fading "Nice work")
  // The daily question card in #general (learn/DailyCard.jsx).
  const dailyCtx = useMemo(
    () => ({
      answer: (req) => store.dailyAnswer(req, actor),
      // Wake the daily checker at most every few minutes (it sleeps when idle).
      warm: () => {
        if (Date.now() - dailyWarmAt < 4 * 60000) return;
        dailyWarmAt = Date.now();
        store.dailyAnswer({ warm: true }, actor).catch(() => {});
      },
      subscribe: (day, cb) => store.subscribeDailyAnswer(day, actor.name, cb),
    }),
    [store, actor],
  );
  const labCtx = useMemo(
    () => ({
      logs: labLogs || [],
      shifts: namedShifts,
      tasks: tasks || [],
      me: actor.name,
      isManager: !!actor.admin,
      edit: (l) => setLabLog({ mode: 'edit', day: l.day, person: l.person }),
    }),
    [labLogs, namedShifts, tasks, actor.name, actor.admin],
  );
  // form: the log's fields (labLog.js logFields); then = what to do to tasks
  // ({ done: ids to move to Done, blocked: [{ id, reason }], chips: chip ids to count }).
  // at: which log ({ mode, day, person, shift? }); the open form's by default.
  const saveLabLog = async (form, then = {}, at = null) => {
    const st = at || labLog || { mode: 'missing', day: owedDay, person: actor.name };
    const id = logId(st.day, st.person);
    const prev = (labLogs || []).find((l) => l.id === id);
    // 4.0 logs from Today or the catch-up list name that day's shifts too.
    const dayShifts = st.shift?.id ? [st.shift.id] : four ? (owedAll.find((o) => o.day === st.day)?.shifts || []).map((s) => s.id).filter(Boolean) : [];
    const shiftIds = [...new Set([...(prev?.shiftIds || []), ...dayShifts])].slice(-10);
    const saved = { day: st.day, person: st.person, uid: prev?.uid || actor.uid, at: prev?.at || Date.now(), ...form, shiftIds };
    await store.saveLabLog(id, saved, actor);
    setJustLogged((x) => [...x, { ...saved, id, person: st.person, day: st.day }]);
    const byId = new Map((tasks || []).map((t) => [t.id, t]));
    for (const tid of then.done || []) {
      const t = byId.get(tid);
      if (t && t.status !== 'done') await api.update(t, { status: 'done' });
    }
    for (const { id: tid, reason } of then.blocked || []) {
      const t = byId.get(tid);
      if (t && t.status !== 'blocked') await api.update(t, { status: 'blocked', ...(reason ? { blockedReason: reason } : {}) });
    }
    if (then.chips?.length) store.bumpLabChips?.(then.chips);
    const ended = st.mode === 'end' && !!st.shift;
    if (ended)
      await api.updateShift(st.shift.id, {
        note: st.shift.note || '',
        subteam: st.shift.subteam || '',
        taskIds: form.taskIds,
        end: Date.now(),
      });
    if (!at) setLabLog(null);
    if (st.person !== actor.name) return setToast({ text: four ? 'Saved to the Lab log.' : 'Saved to #lab-log.' });
    const all = [...(labLogs || []).filter((l) => l.id !== id), { ...saved, id }];
    const shiftsNow = ended ? namedShifts.map((x) => (x.id === st.shift.id ? { ...x, end: Date.now() } : x)) : namedShifts;
    const lines = payoffLines(actor.name, saved, all, shiftsNow, tasks || []);
    // 4.0: a short message that fades by itself; before: the card with Close.
    if (four) {
      setCaughtUp((x) => [...x.filter((d) => d.day !== st.day), { day: st.day, shifts: owedAll.find((o) => o.day === st.day)?.shifts || [] }]);
      setLabToast({ lines, ended, at: Date.now() });
    } else setLabPayoff({ lines, ended });
  };
  // "Same as last time" for a day: { label: 'Same as Thu', form }, or null
  // with no earlier log (labLog.js sameAsLast).
  const sameFor = (day) => {
    const prev = previousLog(actor.name, [...(labLogs || []), ...justLogged], day);
    const form = prev && sameAsLast(prev, { day, person: actor.name, tasks: tasks || [], shifts: namedShifts, subteams: peopleCtx.infoOf(actor.name).subteams });
    return form ? { label: sameLabel(prev.day), form } : null;
  };
  // One tap: saves that day's log as the same as last time.
  const saveSame = (day, form) =>
    saveLabLog(
      logFields({ ...form, photos: [], voice: null }),
      { done: [], blocked: [], chips: form.chips },
      { mode: 'missing', day, person: actor.name },
    );
  // The Lab log page (lablog/LabLogPage.jsx): older logs, its reactions and
  // comments (#lab-log messages, shared/labPage.js), and the nudge.
  const renameLog = useCallback(
    (l) => {
      const out = l.person && rename(l.person) !== l.person ? { ...l, person: rename(l.person) } : l;
      return Array.isArray(l.workedWith) && l.workedWith.some((n) => rename(n) !== n) ? { ...out, workedWith: l.workedWith.map(rename) } : out;
    },
    [rename],
  );
  const loadOlderLogs = useCallback(
    async (from, to) => {
      const got = (await store.loadLabLogs?.(from, to)) || [];
      return Object.assign(got.map(renameLog), got.partial && { partial: true });
    },
    [store, renameLog],
  );
  const subscribeLabThreads = useCallback(
    (ids, cb) => (store.subscribeLabThreads ? store.subscribeLabThreads(ids, cb, (e) => console.warn('lab log comments', e)) : (cb([]), () => {})),
    [store],
  );
  const labApi = {
    // The log's reactions message is the server's (made on the first reaction).
    react: async (logId, emoji, on, hasEntry) => {
      if (!hasEntry) {
        const r = await api.labLogTools({ action: 'thread', id: logId });
        if (r?.note) return r;
      }
      try {
        await store.react('lab-log', entryMsgId(logId), emoji, actor, on);
      } catch (e) {
        return { note: noteFor(e, 'That didn’t go through') };
      }
      return { ok: true };
    },
    comment: async (logId, text) => {
      const r = commentData({ logId, text, roster, mentionsOn: controls.isOn('mentions') });
      if (r.error) return r;
      await store.sendMessage('lab-log', r.data, actor, null, { onError: () => setToast(problem('Your comment didn’t go through.')) });
      return { ok: true };
    },
    editComment: async (m, text) => {
      const r = commentData({ logId: m.labLog, text, roster, mentionsOn: controls.isOn('mentions') });
      if (r.error) return r;
      await store.editMessage('lab-log', m.id, { text: r.data.text, mentions: r.data.mentions });
      return { ok: true };
    },
    removeComment: (m) => store.deleteMessage('lab-log', m),
    nudge: (row) => api.labLogTools({ action: 'nudge', person: row.person, day: row.day }),
  };
  // Ending a short shift: "Quick visit, nothing to log".
  const endQuickVisit = async (shift) => {
    await api.updateShift(shift.id, { note: shift.note || '', subteam: shift.subteam || '', taskIds: shift.taskIds || [], end: Date.now() });
    setLabLog(null);
    setToast({ text: 'Shift ended. Thanks for stopping by.' });
  };

  const startMyShift = useCallback(
    // at: when it started (4.0's "Started earlier?" on Shifts), else now.
    async (extra = {}, at = Date.now()) => {
      // Already on one: 4.0, your shift's card on the Shifts tab; without
      // 4.0, the top bar's pop-up.
      if (liveMyShift.current) return four ? setView('shifts') : setShiftPanel(true);
      await api.startShifts([actor.name], at, extra);
      setToast({
        text: 'Shift started',
        action: { label: 'Undo', run: () => liveMyShift.current && api.deleteShift(liveMyShift.current.id) },
      });
    },
    [api, actor.name, setView, four],
  );
  // 4.0: your shift's End, Cancel shift and Not going after all live on the
  // Shifts tab's card (the clock in the top bar and its pop-up are gone).
  // Without 4.0 the top bar's pop-up has them (shiftButton below).
  // End asks for the lab log first (it ends the shift when saved), unless the
  // lab log is switched off. Returns false when it ended the shift right away.
  const endMyShift = () => {
    const s = liveMyShift.current;
    if (!s) return false;
    if (controls.labLog === 'off') {
      api.updateShift(s.id, { end: Date.now() });
      return false;
    }
    setLabLog({ mode: 'end', day: dayOf(s.start), person: actor.name, shift: s });
    return true;
  };
  // Cancel shift (its first 2 minutes on the card): deleted, as if it never
  // started, the same call the top bar's pop-up made. No log, no hours.
  // The rules allow it for 15 minutes by the server's clock: a device clock
  // far behind can pass the card's check and still be refused. Then the shift
  // stays (the store puts it back) and the toast says why, never "canceled".
  const deleteMine = (s) =>
    store.deleteShift(s.id).then(
      () => true,
      (e) => {
        console.error(e);
        setToast({
          text:
            e?.code === 'permission-denied'
              ? 'Couldn’t cancel: the shift is past the 15 minutes it can be taken back (check this device’s clock). End it instead.'
              : e?.message || 'Couldn’t cancel the shift. Try again.',
          stays: true,
        });
        return false;
      },
    );
  const cancelMyShift = async () => {
    const s = liveMyShift.current;
    if (!s) return false;
    if (!(await deleteMine(s))) return false;
    setToast({ text: 'Shift canceled' });
    return true;
  };
  // An auto shift cancelled: the check-in answer for that time becomes No
  // too (it's never started again either way: functions/autoshift.js).
  const notGoingMyShift = async () => {
    const s = liveMyShift.current;
    if (!s) return false;
    if (!(await deleteMine(s))) return false;
    const c = checkins.find((x) => x.id === s.checkinId) || checkins.find((x) => x.date === s.day);
    const was = c && answerOf(c, actor.name, rename);
    if (c && was?.[s.auto] === true) {
      const { at: _at, ...kept } = was;
      // ok(): its own toast if the answer didn't save (the shift is gone either way).
      if (!(await ok(store.answerCheckin(c.id, actor.name, { ...kept, [s.auto]: false })))) return true;
      setToast({ text: 'Shift canceled. Your check-in answer is now No.' });
    } else setToast({ text: 'Shift canceled' });
    return true;
  };

  // Casino reports (Disputes.jsx): only the owner (Asher, REQUESTS_TO) sees
  // every report and decides; everyone else, other team managers too, sees
  // their own under Jackson coins, Reports.
  const ownsReports = actor.admin && actor.name === REQUESTS_TO;
  const [disputes, setDisputes] = useState([]);
  const [disputesOpen, setDisputesOpen] = useState(false);
  const [coinsTab, setCoinsTab] = useState('wallet');
  // Daily and weekly goals (functions/goals.js): your docs for today and this week.
  const goalDay = teamDay(Date.now());
  const goalMon = teamWeek(Date.now());
  const [goalDocs, setGoalDocs] = useState(null);
  useEffect(
    () => (store.subscribeGoals && !actor.preview ? store.subscribeGoals(actor.name, goalDay, goalMon, setGoalDocs) : undefined),
    [store, actor.name, actor.preview, goalDay, goalMon],
  );
  // Which loan a notification or Today line opened (Loans.jsx scrolls to it).
  const [loanFocus, setLoanFocus] = useState(null);
  // The checklist item a notification or a task opened (ChecklistsView scrolls to it).
  const [checklistFocus, setChecklistFocus] = useState(null);
  useEffect(() => (store.subscribeDisputes ? store.subscribeDisputes(actor, setDisputes) : undefined), [store, actor.name, actor.admin]);
  const openDisputes = ownsReports ? disputes.filter((x) => x.status === 'open').length : 0;
  const myDisputes = useMemo(() => disputes.filter((x) => x.by === actor.name), [disputes, actor.name]);

  // Where a notification points: 'task:<id>', 'chat:<channel>', or 'view:<tab>'.
  const liveTasks = useRef(tasks);
  liveTasks.current = tasks;
  // 4.0: 'lablog:<shift id>' opens that shift's log (a running shift's ends it
  // when saved); 'checkin:<id>' opens Today, where the check-in card is.
  const liveLab = useRef(null);
  liveLab.current = { shifts: namedShifts, four, off: controls.labLog === 'off', me: actor.name };
  const [labFor, setLabFor] = useState('');
  useEffect(() => {
    if (!labFor) return;
    const s = namedShifts.find((x) => x.id === labFor && x.person === actor.name);
    if (!s) return;
    setLabFor('');
    // Already logged since it started: nothing to ask (Today shows it's done).
    const done = (labLogs || []).find((l) => l.person === actor.name && l.day === dayOf(s.start) && Math.max(l.updatedAt || 0, l.at || 0) >= s.start);
    if (!done || !s.end) setLabLog(s.end ? { mode: 'push', day: dayOf(s.start), person: actor.name, shift: s } : { mode: 'end', day: dayOf(s.start), person: actor.name, shift: s });
  }, [labFor, namedShifts, labLogs, actor.name]);
  const liveOwner = useRef(ownsReports);
  liveOwner.current = ownsReports;
  // What happens after you book / order from an ad (adOrders.js): only yours.
  const [adOrders, setAdOrders] = useState([]);
  useEffect(() => store.subscribeAdOrders(actor.name, setAdOrders), [store, actor.name]);
  const [trackId, setTrackId] = useState(null);
  const [ordersOpen, setOrdersOpen] = useState(false);
  // Links into the Arcade (old #arcade links too: notifications, the games
  // page), when it's on: true when it took the link.
  const arcadeLink = useRef(() => false);
  arcadeLink.current = (target) => {
    const r = arcadeOn ? arcadeRoute(target, true) : null;
    if (!r) return false;
    openArcade(r);
    return true;
  };
  // Links into the Lab log (old #lab-log links too, and a comment's
  // notification, which opens that log), when it's on.
  const labLink = useRef(() => false);
  labLink.current = (target) => {
    const r = labOn ? labRoute(target, true) : null;
    if (!r) return false;
    openLabLog(r);
    return true;
  };
  // Season Wrapped (a notification, Trotbot's post): your story, once it's open.
  const wrappedShow = useRef(() => {});
  const goTo = useCallback(
    (target) => {
      if (target === 'wrapped') return wrappedShow.current();
      // A kudos: your own profile, at the Kudos section ('kudos:<id>').
      if (target === 'kudos' || String(target || '').startsWith('kudos:')) return kudosOpen.current();
      if (arcadeLink.current(target)) return;
      if (labLink.current(target)) return;
      const [kind, id] = (target || '').split(/:(.*)/s);
      if (kind === 'task') {
        if (liveTasks.current && !liveTasks.current.some((t) => t.id === id)) setToast({ text: 'That task was deleted.' });
        else setOpenId(id);
      } else if (kind === 'chat') {
        setChatChannel(id);
        setView('chat');
        // 4.0: straight into the conversation, ready to answer.
        setChatHome(false);
        setChatArrive((a) => ({ focus: true, jump: null, n: a.n + 1 }));
      } else if (kind === 'view') setView(id);
      // A wish (its status moved, or a part's "From the wishlist").
      else if (kind === 'wish') {
        setWishFocus({ id, at: Date.now() });
        setView('wishlist');
      }
      // A checklist item someone gave you: 'checklist:<list>/<item>'.
      else if (kind === 'checklist') {
        setChecklistFocus({ id, at: Date.now() });
        setView('checklists');
      }
      else if (kind === 'loans') {
        setLoanFocus(id || null);
        setCoinsTab('loans');
        setCoinsOpen(true);
      } else if (kind === 'coins') {
        setCoinsTab(id || 'wallet');
        setCoinsOpen(true);
      } else if (kind === 'disputes') {
        if (liveOwner.current) setDisputesOpen(true);
        else {
          setCoinsTab('reports');
          setCoinsOpen(true);
        }
      } else if (kind === 'requests') setShowRequests(id || true);
      else if (kind === 'channels') setChanDlg(id === 'requests' ? 'review' : 'request');
      else if (kind === 'adorder') setTrackId(id);
      else if (kind === 'shutdown') setShutdownPage('messages');
      else if (kind === 'checkin') setView('today');
      else if (kind === 'lablog') {
        const lab = liveLab.current;
        setView(lab.four ? 'today' : 'shifts');
        // Shifts may still be loading when the app opens from the notification.
        if (lab.four && !lab.off) setLabFor(id);
      }
      else if (kind === 'shift') {
        // "Still at the lab?": the End panel if the shift is still running.
        // "Tap to check in" (shift:check): the panel, and the location check.
        if (id === 'check') {
          wantLabCheck.current = true;
          setLabWant((n) => n + 1);
        }
        // Without 4.0: the top bar's pop-up when the shift is still running.
        if (!liveLab.current.four && liveMyShift.current) setShiftPanel(true);
        else setView('shifts');
      }
    },
    [setChatChannel, setView],
  );
  // A share card's button (arcade/ShareCard.jsx): its place in the Arcade
  // (#arcade itself if the Arcade is off here).
  useEffect(() => onArcadeGo((t) => arcadeLink.current(t) || goTo('chat:arcade')), [goTo]);
  // /games, Pet City's door and the like (GamesPicker's openGames) open the Arcade.
  useEffect(
    () =>
      arcadeOn
        ? onOpenGames((o) => {
            if (o?.close) return;
            openArcade({ tab: 'home', ...(o?.game && GAME_BY_ID[o.game] && { sheet: o.game }), ...(o?.tab === 'tournaments' && { tourneys: true }) });
          })
        : undefined,
    [arcadeOn, openArcade],
  );
  // Tapped a phone notification: it opens the site with ?open=…, or messages
  // an open tab. A link into the Lab log or the Arcade waits until Controls
  // are in: before that 4.0 looks off, and the link opened nothing.
  const linksReady = controlsIn || loadWaitOver;
  useEffect(() => {
    const target = new URLSearchParams(location.search).get('open');
    if (!target || (!linksReady && (labRoute(target) || arcadeRoute(target, true)))) return;
    goTo(target);
    const rest = location.search
      .slice(1)
      .split('&')
      .filter((p) => p && !p.startsWith('open='))
      .join('&');
    history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  }, [goTo, linksReady]);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const onMessage = (e) => e.data?.type === 'open' && goTo(e.data.open);
    sw.addEventListener('message', onMessage);
    sw.startMessages?.();
    return () => sw.removeEventListener('message', onMessage);
  }, [goTo]);
  const setF = (patch) => setFilters({ ...EMPTY_FILTERS, ...filters, ...patch });
  const anyFilter = filters.q || filters.person || filters.subteam || filters.priority || filters.statuses.length || filters.hideDone || filters.dueBefore;

  // Without 4.0: the ⏱ in the top bar and its pop-up, as before. 4.0 has your
  // shift's card on the Shifts tab instead (the top bar's clock is gone there).
  const shiftButton = four ? null : (
    <ShiftButton
      shift={myShift}
      open={shiftPanel}
      setOpen={setShiftPanel}
      myTasks={myOpenTasks}
      onStart={startMyShift}
      onUpdate={(patch) => myShift && api.updateShift(myShift.id, patch)}
      // Ending a shift asks for the lab log first (it ends the shift when saved),
      // unless the lab log is switched off.
      onEnd={
        controls.labLog === 'off'
          ? undefined
          : (details) =>
              myShift && setLabLog({ mode: 'end', day: dayOf(myShift.start), person: actor.name, shift: { ...myShift, ...details } })
      }
      onCancel={() => {
        setShiftPanel(false);
        if (myShift) api.deleteShift(myShift.id);
      }}
      // An auto shift cancelled: the check-in answer for that time becomes No
      // too (it's never started again either way: functions/autoshift.js).
      onNotGoing={async () => {
        setShiftPanel(false);
        const s = myShift;
        if (!s) return;
        await api.deleteShift(s.id);
        const c = checkins.find((x) => x.id === s.checkinId) || checkins.find((x) => x.date === s.day);
        const was = c && answerOf(c, actor.name, rename);
        if (c && was?.[s.auto] === true) {
          const { at: _at, ...kept } = was;
          await api.answerCheckin(c.id, { ...kept, [s.auto]: false });
        }
        setToast({ text: 'Shift canceled. Your check-in answer is now No.' });
      }}
      labCheck={labCheck}
      // Already on Shifts: no link to it.
      onOpenTab={
        view === 'shifts'
          ? null
          : () => {
              setShiftPanel(false);
              setView('shifts');
            }
      }
    />
  );
  // Winter (4.0, in the season): the season's looks in the theme menu. A
  // color theme picked there turns the season's look off on this device
  // until the next season. Changing your look (4.0) shows Undo.
  const seasonOn = four && winter.season && controls.isOn('themes');
  const lookName = (look, pal) =>
    look ? LOOKS.find((l) => l.id === look)?.label : pal === 'profile' ? 'My profile' : pal === 'custom' ? 'Custom' : PALETTES.find((p) => p.id === pal)?.label || 'Team navy';
  const switchLook = (next) => {
    const before = { palette, season: seasonChoice };
    const from = allSeen.look;
    const was = lookName(winter.look, palette);
    const nextLook = next.choice ? (LOOKS.some((l) => l.id === next.choice.look) ? next.choice.look : null) : winter.look;
    const now = lookName(nextLook, next.palette ?? palette);
    if ('palette' in next) setPalette(next.palette);
    if ('choice' in next) setSeasonChoice(next.choice);
    if (four && now !== was)
      undoable({
        text: `Switched to ${now}`,
        undo: () => myLook.undo(before, from, allSeen.look),
        stays: false, // the menu changes it back any time
      });
  };
  const themeMenuProps = {
    colorsOn: controls.isOn('themes'),
    calm,
    setCalm,
    theme,
    setTheme,
    palette,
    setPalette: (id) => (seasonOn ? switchLook({ palette: id, choice: lookChoice('off', winter.level, winter.day) }) : four ? switchLook({ palette: id }) : setPalette(id)),
    season: seasonOn
      ? {
          look: winter.look,
          level: winter.level || 'medium',
          pickLook: (id) => switchLook({ choice: lookChoice(id, winter.level || 'medium', winter.day) }),
          pickLevel: (lv) => setSeasonChoice(lookChoice(winter.look, lv, winter.day)),
        }
      : null,
    customColors: customTheme.colors || CUSTOM_DEFAULT.colors,
    profileColors: profileTheme.colors,
    onCustom: () => {
      if (seasonOn) setSeasonChoice(lookChoice('off', winter.level, winter.day));
      setPalette('custom');
      setThemeMenu(false);
      setPhoneSheet(null);
      setMeMenu(false);
      setStudio(true);
    },
  };
  // Person, subteam, priority, Hide done, Clear, and Recently deleted (a sheet on phones).
  const filterControls = (
    <>
      <select className="filter" value={filters.person} onChange={(e) => setF({ person: e.target.value })} aria-label="Person">
        <option value="">Everyone</option>
        <option value="__me">Me ({actor.name.split(' ')[0]})</option>
        <option value="__none">Unassigned</option>
        {roster.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <select className="filter" value={filters.subteam} onChange={(e) => setF({ subteam: e.target.value })} aria-label="Subteam">
        <option value="">All subteams</option>
        {SUBTEAMS.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <select className="filter" value={filters.priority} onChange={(e) => setF({ priority: e.target.value })} aria-label="Priority">
        <option value="">Any priority</option>
        {PRIORITIES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <button className={`chip${filters.hideDone ? ' on' : ''}`} onClick={() => setF({ hideDone: !filters.hideDone })}>
        Hide done
      </button>
      {filters.dueBefore && (
        <button className="chip on" onClick={() => setF({ dueBefore: '' })} title="Show tasks with any due date">
          Due before {parseDay(filters.dueBefore).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </button>
      )}
      {anyFilter ? (
        <button className="link-btn" onClick={() => setFilters(EMPTY_FILTERS)}>
          Clear
        </button>
      ) : null}
      {trash.length > 0 && (
        <button className="chip trash-chip" onClick={() => setShowTrash(true)}>
          Recently deleted ({trash.length})
        </button>
      )}
    </>
  );
  // Pretend ads (Asher's 📺 Ads page controls them).
  const isOwner = actor.admin && actor.name === REQUESTS_TO;
  const [adSubs, setAdSubs] = useState([]);
  useEffect(() => store.subscribeAdSubmissions(setAdSubs), [store]);
  const [adsPage, setAdsPage] = useState(false);
  const [commandsPage, setCommandsPage] = useState(false);
  // Asher's shutdown switch (Shutdown.jsx) and the replies people send him.
  const [shutdownPage, setShutdownPage] = useState(false);
  const [controlsPage, setControlsPage] = useState(false);
  const [usagePage, setUsagePage] = useState(false);
  const [wrappedPage, setWrappedPage] = useState(false); // team management's Season Wrapped (4.0)
  // 4.0: Me → Notifications, every chat's switch on one page.
  const [notifyPage, setNotifyPage] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  // Asher asked to reset my password (answered in ResetGate).
  const [resetRequest, setResetRequest] = useState(null);
  useEffect(() => (store.subscribeResetRequest && !actor.preview ? store.subscribeResetRequest(actor.name, setResetRequest) : undefined), [store, actor.name, actor.preview]);
  const [shutdownReplies, setShutdownReplies] = useState([]);
  useEffect(() => (isOwner ? store.subscribeShutdownReplies(setShutdownReplies) : undefined), [store, isOwner]);
  const shutdownNew = shutdown?.on ? shutdownUnread(shutdownReplies, actor.name) : 0;
  const [adStats, setAdStats] = useState({});
  useEffect(() => store.subscribeAdStats(setAdStats), [store]);

  // Jackson coins: earned from tasks and hours (ads don't pay anyone);
  // spending, gifts, and bonuses are in the ledger.
  const [ledger, setLedger] = useState([]);
  // coinReload: start the coins and bank listeners over (Coins screen: refresh).
  const [coinReload, setCoinReload] = useState(0);
  // Coins the server just paid you for a streak milestone, a bingo line or
  // the closest guess: a toast, and a burst for streaks and big wins. The
  // newest one seen is kept on this device so a reload doesn't repeat it.
  useEffect(() => {
    const mine = ledger.filter(
      (x) => x.type === 'award' && ['streak', 'bingo', 'predict'].includes(x.source) && rename(x.person || '') === actor.name && x.at,
    );
    if (!mine.length) return;
    let seen = 0;
    try {
      seen = Number(localStorage.getItem('awards-seen') || 0);
    } catch {
      /* private mode */
    }
    const fresh = mine.filter((x) => x.at > seen && x.at > Date.now() - 10 * 60000).sort((a, b) => a.at - b.at);
    try {
      localStorage.setItem('awards-seen', String(Math.max(seen, ...mine.map((x) => x.at))));
    } catch {
      /* private mode */
    }
    if (!fresh.length) return;
    const total = fresh.reduce((t, x) => t + x.amount, 0);
    const streak = fresh.find((x) => x.source === 'streak');
    const big = streak || fresh.find((x) => x.source === 'predict' || /full card/.test(x.label || ''));
    setToast({ text: `${(streak || fresh.at(-1)).label.replace(/^Streak: /, '')}: +${coinStyled(total)} coins` });
    if (big) celebrate();
  }, [ledger, rename, actor.name]);
  const [coinsOpen, setCoinsOpen] = useState(false);
  // The ledger only loads whole (every entry anyone has, thousands by now, on
  // every start) once someone else's coins are needed: the Coins screen (its
  // boards, loans, team management's Everyone), casino reports, the Ads page,
  // Controls' Coin tools, or /balance @someone, /leaderboard and /whois (api.everyoneCoins). Until
  // then it's just the entries your own balance is counted from, which is the
  // same balance. Once loaded it stays for the visit.
  // ledgerAll: the ledger on hand is the whole one, from the server.
  const [everyoneCoins, setEveryoneCoins] = useState(false);
  // Controls → Coin tools: open since the owner first looked at it, and what's been
  // typed there and not saved yet (kept when Controls closes).
  const [coinToolsOpen, setCoinToolsOpen] = useState(false);
  const [coinDraft, setCoinDraft] = useState({});
  const needEveryone = coinsOpen || adsPage || coinToolsOpen || (disputesOpen && ownsReports);
  useEffect(() => {
    if (needEveryone) setEveryoneCoins(true);
  }, [needEveryone]);
  const wholeLedger = everyoneCoins || needEveryone || !store.subscribeMyCoins;
  const [ledgerAll, setLedgerAll] = useState(false);
  // Every name you've had (old entries keep the name they were saved with).
  const myNames = useMemo(
    () => [actor.name, ...Object.keys(renames).filter((k) => k !== actor.name && rename(k) === actor.name)].join('\n'),
    [actor.name, renames, rename],
  );
  useEffect(() => {
    if (wholeLedger)
      return store.subscribeCoins((list, meta) => {
        setLedger(list);
        // An answer from this device's saved copy can be only part of the
        // ledger (what was saved from your own entries): everyone's coins
        // count as here once the server's answer is.
        if (!meta?.cached) setLedgerAll(true);
        seenCoins('ledger');
      });
    setLedgerAll(false);
    return store.subscribeMyCoins(myNames.split('\n'), (list) => {
      setLedger(list);
      seenCoins('ledger');
    });
  }, [store, seenCoins, coinReload, wholeLedger, myNames]);
  // /balance @someone, /leaderboard, /whois: true once everyone's coins are
  // here; false offline or if they take too long (the command says so
  // instead of posting a wrong number).
  const everyoneWaits = useRef([]);
  useEffect(() => {
    if (!ledgerAll) return;
    everyoneWaits.current.forEach((done) => done(true));
    everyoneWaits.current = [];
  }, [ledgerAll]);
  const ledgerAllRef = useRef(ledgerAll);
  ledgerAllRef.current = ledgerAll;
  const loadEveryoneCoins = useCallback(() => {
    if (ledgerAllRef.current) return Promise.resolve(true);
    setEveryoneCoins(true);
    if (!isOnline()) return Promise.resolve(false);
    return new Promise((done) => {
      everyoneWaits.current.push(done);
      setTimeout(() => done(false), 45000);
    });
  }, []);
  // The coin season (the owner's reset, settings/coinSeason) and each finished
  // season's hall of fame: every balance counts from the season's start.
  const [coinSeason, setCoinSeason] = useState(null);
  useEffect(() => (store.subscribeCoinSeason ? store.subscribeCoinSeason(setCoinSeason) : undefined), [store]);
  const [seasons, setSeasons] = useState([]);
  useEffect(() => (store.subscribeSeasons ? store.subscribeSeasons(setSeasons) : undefined), [store]);
  const coinCfg = useMemo(() => coinSettings(settings.coins, coinSeason), [settings.coins, coinSeason]);
  // The one-time "New coin season" card, once per season per person (not
  // before the account says it wasn't closed on another device).
  const showSeasonCard = !!coinCfg.season && who !== 'wait' && coinCfg.season.n > (allSeen.coin || 0) && Date.now() - coinCfg.season.from < 21 * 86400000;
  const closeSeasonCard = () => {
    const n = coinCfg.season?.n || 0;
    setSeasonSeen(n);
    try {
      localStorage.setItem(myKey('coin-season-seen'), String(n));
    } catch {
      /* storage unavailable: shows again next visit */
    }
  };
  // Casino and economy winnings/losses (bank) and the Friday lottery; the
  // play function writes them.
  const [bank, setBank] = useState({});
  useEffect(
    () =>
      store.subscribeBank((b) => {
        setBank(b);
        seenCoins('bank');
      }),
    [store, seenCoins, coinReload],
  );
  const [lottery, setLottery] = useState(null);
  useEffect(() => store.subscribeLottery(setLottery), [store]);
  // The daily jackpot (4.0): its latest pot docs, only while it's on for me.
  const jackpotOn = controls.v4 && controls.isOn('jackpot') && controls.isOn('coins') && !!store.subscribeJackpot;
  const [jackpotDocs, setJackpotDocs] = useState([]);
  useEffect(() => (jackpotOn ? store.subscribeJackpot(setJackpotDocs) : setJackpotDocs([])), [store, jackpotOn]);
  const jackpotNowDay = jackpotDay(now);
  const jackpot = useMemo(
    () =>
      jackpotOn
        ? {
            day: jackpotNowDay,
            today: teamDay(now),
            pot: jackpotDocs.find((d) => d.id === jackpotNowDay) || null,
            last: jackpotDocs.filter((d) => d.drawn && d.result && d.result.kind !== 'none').sort((a, b) => b.drawAt - a.drawAt)[0]?.result || null,
            cfg: coinCfg.jackpot,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [jackpotOn, jackpotDocs, jackpotNowDay, coinCfg.jackpot],
  );
  // Under everyone's current name (shifts, the ledger, and banks keep the
  // name they were saved with), and counted up to this minute, so time on a
  // running shift keeps adding up.
  const coinMinute = Math.floor(now / 60000) * 60000;
  const coinData = useMemo(
    () => coinInput({ tasks: tasks || [], shifts, ledger, bank: Object.values(bank), rename, cfg: coinCfg, names: roster, now: coinMinute }),
    [tasks, shifts, ledger, bank, coinCfg, rename, roster, coinMinute],
  );
  const walletOf = useCallback((name) => wallet(name, coinData), [coinData]);
  const myWallet = useMemo(() => walletOf(actor.name), [walletOf, actor.name]);
  // What the screen shows: the coins from before a bet until its result shows.
  const shownWallet = useShownWallet(myWallet);
  const sync = useCoinSync(myWallet);
  // The Arcade's header: my bank doc (the /daily streak and the /work, /beg
  // and /rob waits, my old names' too), today's game limit left, my bet limit.
  const myBankDoc = useMemo(() => {
    if (!arcadeOn) return null;
    const mine = Object.values(bank).filter((b) => b?.name && rename(b.name) === actor.name);
    return mine.length ? withOldCooldowns(mine[0], mine.slice(1)) : {};
  }, [arcadeOn, bank, rename, actor.name]);
  const arcadeGameLeft = useMemo(
    () => (arcadeOn ? gameLimitLeft(ledger.map((e) => (e?.person ? { ...e, person: rename(e.person) } : e)), actor.name, teamDay(coinMinute)) : 0),
    [arcadeOn, ledger, rename, actor.name, coinMinute],
  );
  const arcadeWeek = useMemo(() => (arcadeOn ? { rows: weeklyBoard(coinData.bank, teamWeek(coinMinute)) } : null), [arcadeOn, coinData.bank, coinMinute]);
  // Where a share can go: the Lounge first, then channels and DMs I can post in.
  const sharePlaces = useMemo(
    () =>
      arcadeOn
        ? [
            { key: 'arcade', label: 'Lounge', icon: 'arcade' },
            ...convs.channels
              .filter((c) => c.key !== 'arcade' && c.key !== 'lab-log' && !c.announce && (!c.private || c.mine))
              .map((c) => ({ key: c.key, label: `#${c.name}`, icon: c.private ? 'lock' : 'hash' })),
            ...convs.dms.filter((d) => d.mine !== false).map((d) => ({ key: d.key, label: d.label || d.short || 'Message', icon: 'person' })),
          ]
        : [],
    [arcadeOn, convs],
  );
  // Season Wrapped (4.0): your card can go to #general or a DM.
  const wrappedPlaces = useMemo(
    () =>
      four
        ? [
            ...convs.channels.filter((c) => c.key === 'general').map((c) => ({ key: c.key, label: `#${c.name}`, icon: 'hash' })),
            ...convs.dms.filter((d) => d.mine !== false).map((d) => ({ key: d.key, label: d.label || d.short || 'Message', icon: 'person' })),
          ]
        : [],
    [four, convs],
  );
  const sayToast = useCallback((what, action) => setToast(toToast(what, action)), []);
  const wrapped = useWrapped({ store, actor, four, places: wrappedPlaces, onToast: sayToast });
  wrappedShow.current = wrapped.open;
  const wrappedAdmin =
    four && actor.admin && store.wrapped ? (
      <WrappedAdmin state={wrapped.state} call={(req) => store.wrapped(req, actor)} onPlay={wrapped.play} onToast={sayToast} />
    ) : null;
  coinSync.current = { noteServer: sync.noteServer, walletOf };
  // Hidden coins (3.2): on unless Controls turns them (or coins) off.
  const hiddenCoinsOn = !!store.hiddenCoin && controls.isOn('coins') && controls.isOn('hiddenCoins');
  const askHiddenCoin = useCallback((req) => store.hiddenCoin(req, actor), [store, actor]);
  // Demo mode runs the server's goal checks (functions/goals.js, through earn.js) here.
  const walletRef = useRef(walletOf);
  walletRef.current = walletOf;
  useEffect(() => {
    if (!store.scaleTick) return undefined;
    store.useWallets?.((n) => walletRef.current(n));
    const t = setTimeout(() => store.scaleTick(actor.name), 1500);
    return () => clearTimeout(t);
  }, [store, actor.name, myWallet.balance]);
  // Loans (Loans.jsx): mine, either side, and every bank loan for the owner.
  const loans = useLoans({ store, actor, call: api.loan, balance: myWallet.balance, walletOf });
  // Gambling buddy (functions/buddy.js): the locks I'm in (every one for the
  // owner). My own lock goes to src/buddy.js, for the casino cards and commands.
  const [buddyLocks, setBuddyLocks] = useState([]);
  useEffect(() => (store.subscribeBuddy ? store.subscribeBuddy(actor, setBuddyLocks) : undefined), [store, actor.name, actor.admin]);
  const buddy = useMemo(() => {
    const v = buddyView(buddyLocks, actor.name, rename);
    return { ...v, all: buddyLocks, isOwner: !!isOwner, call: api.buddy };
  }, [buddyLocks, actor.name, rename, isOwner, api]);
  useEffect(() => {
    setBuddyLock(buddy.mine);
    return () => setBuddyLock(null);
  }, [buddy.mine]);
  // bank: the bank's requests, the owner's own page with 4.0.
  const openLoans = useCallback((id, bank = false) => {
    setLoanFocus(id || null);
    setCoinsTab(bank === true && four ? 'bank' : 'loans');
    setCoinsOpen(true);
  }, [four]);
  // The market and pets (market.js): perks, purchases, pets, tournaments.
  const market = useMarketData(store, {
    actor,
    rename,
    renames,
    shifts: namedShifts,
    balanceOf: (n) => walletOf(n).balance,
    coinsOn: controls.isOn('coins'),
    photosOn: controls.isOn('photos'),
    inactive,
    coinsOffForTeam: (controls.doc?.off || []).includes('coins'),
    onToast: sayToast,
    onBalance: (b) => sync.noteServer(b),
  });
  cmdData.current = {
    roster,
    lottery,
    everyoneCoins: loadEveryoneCoins,
    team: {
      commandCfg: commandCfgFor(settings.commands || {}, controls, { loansOn: loans.cfg.on || controls.exempt }),
      // /loan (loanCommand.js): the loans it checks, and the coins screen on Loans, filled in.
      loans,
      openLoan: (p) => (openLoanForm(p), openLoans(p.focus)),
      tasks: tasks || [],
      runs: () => runs,
      createRun: (data) => api.createRun(data),
      subteamOf: (conv) => convs.channels.find((c) => c.id === conv)?.subteam || '',
      myShift: () => liveMyShift.current,
      startShift: () => startMyShift(),
      // Without 4.0: the top bar's pop-up ('panel': its End shift ends it).
      endShift: () => (four ? endMyShift() : (setShiftPanel(true), 'panel')),
      // For the team commands (/hours, /streak, /milestone, /nextmatch, /roster…).
      shifts: namedShifts,
      milestones,
      matches,
      subteamsOf: (name) => peopleInfo.get(name)?.subteams || [],
      onShift: () =>
        shifts
          .filter((x) => !x.end)
          .map((x) => ({ name: rename(x.person || ''), since: x.start }))
          .sort((a, b) => a.since - b.since),
    },
    history: (name) => walletOf(name).history,
    wallet: (name) => {
      const w = walletOf(name);
      // /balance: Earned and Casino the way Stats counts them (coinStats.js).
      return { balance: w.balance, earned: earnedOf(w.history), casino: casinoOf(w.history), stats: coinData.bank[name]?.stats || {} };
    },
    // Inactive members aren't on it (functions/shared/activity.js).
    richest: () =>
      roster
        .filter((n) => !inactive.has(n))
        .map((n) => ({ name: n, coins: walletOf(n).balance }))
        .sort((a, b) => b.coins - a.coins)
        .slice(0, 10),
    whois: (name) => {
      const mine = namedShifts.filter((x) => x.person === name);
      const hours = (list) => hoursOf(mergedMs(list));
      const monday = parseDay(mondayOf(todayISO())).getTime();
      const theirs = (tasks || []).filter((t) => (t.assignees || []).includes(name));
      const st = activeStatus(profiles.get(name));
      return {
        subteams: peopleInfo.get(name)?.subteams || [],
        week: hours(mine.filter((x) => x.start >= monday)),
        hours: hours(mine),
        done: theirs.filter((t) => t.status === 'done').length,
        open: theirs.filter((t) => t.status !== 'done').length,
        coins: walletOf(name).balance,
        onShift: mine.some((x) => !x.end),
        status: st ? `${st.emoji || ''} ${st.text || ''}`.trim() : '',
      };
    },
    countdown: () => {
      if (!nextComp) return null;
      const days = daysUntil(nextComp, teamDay(Date.now()));
      const hype =
        days === 0
          ? 'GO GO GO. Charge everything. 🔋'
          : days <= 3
            ? 'Final stretch. Check the zip ties. Check them again. 🔥'
            : days <= 7
              ? 'One week. Drive practice every day. 🏎️'
              : days <= 21
                ? 'Time to finish the robot and start the notebook. 📓'
                : 'Plenty of time. (There is never plenty of time.) ⏳';
      return {
        days,
        hype,
        label: nextComp.name,
        date: compDates(nextComp, 'long'),
      };
    },
  };
  const coins = useMemo(
    () => ({
      balance: myWallet.balance,
      cfg: coinCfg,
      // Never more than you have (the ledger can't check this itself). True once it's paid.
      spend: (tx) => (tx.amount > myWallet.balance ? Promise.resolve(false) : api.addCoins({ type: 'spend', person: actor.name, ...tx })),
      // The prize as paid (the server may pay less, or nothing), or null.
      prize: (tx) =>
        api.play({ action: 'prize', ...tx }).then((r) => {
          if (r?.note) setToast(problem(r.note.title));
          return r?.entry || null;
        }),
    }),
    [myWallet.balance, coinCfg, api, actor.name],
  );
  // The viewer's own numbers, for targeted ads that know a little too much.
  const viewer = useMemo(() => {
    const name = actor.name;
    const now = Date.now();
    const today = todayISO();
    const monday = parseDay(mondayOf(today)).getTime();
    const mine = (tasks || []).filter((t) => (t.assignees || []).includes(name));
    const myShifts = namedShifts.filter((x) => x.person === name);
    const ended = myShifts.filter((x) => x.end).sort((a, b) => b.end - a.end)[0];
    const latest = [...myShifts].sort((a, b) => b.start - a.start)[0];
    const endHour = ended ? new Date(ended.end).getHours() : -1;
    return {
      name,
      first: name.split(' ')[0],
      hoursWeek: hoursOf(mergedMs(myShifts.filter((x) => x.start >= monday), now)),
      overdue: mine.filter((t) => t.status !== 'done' && isOverdue(t.dueDate, today)).length,
      open: mine.filter((t) => t.status !== 'done').length,
      doneWeek: mine.filter((t) => t.status === 'done' && (t.completedAt || 0) >= monday).length,
      balance: myWallet.balance,
      lastEndHour: endHour >= 0 && endHour < 4 ? endHour + 24 : endHour,
      lastEndText: ended ? new Date(ended.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '',
      onShift: myShifts.some((x) => !x.end),
      daysSinceLab: latest ? Math.floor((now - (latest.end || now)) / 86400000) : 999,
      // -1 with nothing coming up (the countdown ad stays away).
      daysToComp: nextComp ? daysUntil(nextComp, compDay) : -1,
      subteams: peopleInfo.get(name)?.subteams || [],
    };
  }, [actor.name, tasks, namedShifts, myWallet.balance, nextComp, compDay, peopleInfo]);
  const trackOrder = trackId ? adOrders.find((o) => o.id === trackId) : null;
  const activeOrders = useMemo(() => adOrders.filter((o) => orderActive(o, Date.now())).length, [adOrders]);
  // Ads switched off (Controls): as if they were paused.
  const latestAds = useLatestAds(settings.ads);
  const adSettings = useMemo(
    () => (controls.isOn('ads') ? settings : { ...settings, ads: { ...(settings.ads || {}), paused: true } }),
    [settings, controls],
  );
  // Ads never pop up by themselves while a pop-up from the queue is up, or in a
  // session where one showed (set below, once the queue is known).
  const adsQuiet = useRef(() => false);
  const ads = useAdsEngine({
    quiet: () => adsQuiet.current(),
    settings: adSettings,
    actor,
    view,
    shifts,
    submissions: adSubs,
    ledger: coinData.ledger,
    // Coins switched off (Controls): no prizes, skips, or paying to remove ads.
    coins: controls.isOn('coins') ? coins : null,
    viewer,
    competitionDate,
    api,
  });
  botHook.current = ads.onChatSent;
  const inboxButton = (
    <Inbox
      items={[
        ...inbox,
        ...ads.notes.map((n) => ({
          id: n.id,
          type: 'ad',
          title: n.title,
          body: n.body,
          at: n.at,
          read: n.read,
          open: { ad: n.id },
        })),
      ].sort((a, b) => (b.at || 0) - (a.at || 0))}
      pushStatus={pushStatus}
      onEnablePush={enablePush}
      onDisablePush={disablePush}
      onOpen={(open) => (open?.ad ? ads.openNote(open.ad) : goTo(open))}
      onMarkRead={(ids, { all = false } = {}) => {
        ads.markNotesRead(ids.filter((x) => String(x).startsWith('adn-')));
        const real = ids.filter((x) => !String(x).startsWith('adn-'));
        if (real.length) store.markInboxRead(actor.name, real).catch(fail);
        // Mark all read can be undone (your own notifications come back as new).
        if (all && real.length)
          undoable({ text: `Marked ${real.length} read`, undo: () => store.markInboxRead(actor.name, real, false).catch(fail) });
      }}
      onClear={(ids) => {
        ads.clearNotes(ids.filter((x) => String(x).startsWith('adn-')));
        const real = ids.filter((x) => !String(x).startsWith('adn-'));
        if (real.length) store.clearInbox(actor.name, real).catch(fail);
      }}
    />
  );
  const [adPeople, setAdPeople] = useState({});
  useEffect(() => (adsPage ? store.subscribeAdPeople(setAdPeople) : undefined), [adsPage, store]);

  const filterCount = [filters.person && filters.person !== '__me', filters.subteam, filters.priority, filters.hideDone].filter(
    Boolean,
  ).length;

  // iPads and computers: the sidebar, with the page beside it (phones keep
  // the header and bottom tab bar).
  const sidebarOn = [...new Set(views.map(([id]) => (id === 'board' || id === 'table' ? 'tasks' : id)))];
  const weekPlanOn = four && sidebarOn.includes('tasks') && planDue(compDay, { manager: !!actor.admin, handled: planHandled });
  const page = taskView ? 'tasks' : view;
  // The message at the bottom goes with the page it's about (toast.js). The
  // account menu's own pages (Notifications, Help, Controls…) count too.
  const here = [page, showHelp && 'help', showLog && 'log', showRequests && 'requests', showTrash && 'trash', adsPage && 'ads', commandsPage && 'commands', shutdownPage && 'shutdown', controlsPage && 'controls', usagePage && 'usage', wrappedPage && 'wrapped', notifyPage && 'notifications'].filter(Boolean).join('|');
  const toastAt = useRef(null); // { toast, page, at }: where and when it came up
  useEffect(() => {
    const was = toastAt.current;
    if (!toast || was?.toast !== toast) {
      toastAt.current = toast && { toast, page: here, at: Date.now() };
      return;
    }
    const next = afterMove({ toast, from: was.page, to: here, age: Date.now() - was.at });
    if (next === 'adopt') was.page = here;
    else if (next === 'close') setToast(null);
  }, [toast, here]);
  const openPage = (id, sub = '', tour = false) => {
    // Scout (4.0): a screen of the Scout page ('scout:match', from the tour or the pit screen).
    if (id === 'scout' && sub) setScoutAsk({ tab: sub, n: Date.now(), tour });
    // Robot (4.0): the same ('robot:move').
    if (id === 'robot' && sub) setRobotAsk({ tab: sub, n: Date.now() });
    if (id !== 'tasks') return setView(id);
    // 4.0 phones: Tasks opens on Mine (the tour can ask for a view).
    if (four && (sub || phone)) setTasksTab(['mine', 'team', 'board'].includes(sub) ? sub : 'mine');
    const on = views.map(([v]) => v);
    setView(on.includes(tasksMode) ? tasksMode : on.includes('board') ? 'board' : 'table');
  };
  const openConv = (key, arrive = {}) => {
    // #arcade is the Arcade (its Lounge, when it's a message to show).
    if (arcadeOn && key === 'arcade') return openArcade({ tab: arrive.jump ? 'lounge' : 'home' });
    // #lab-log is the Lab log.
    if (labOn && key === 'lab-log') return openLabLog({ tab: 'days' });
    setChatChannel(key);
    setView('chat');
    setChatHome(false);
    setChatArrive((a) => ({ focus: !!arrive.focus, jump: arrive.jump || null, n: a.n + 1 }));
  };
  // Pet City's doors (cityNav.js): to a page, and back from it to the same
  // spot in town, with the Back button over that page or the phone's own back.
  const cityWay = useRef(null);
  if (!cityWay.current) cityWay.current = cityTrips(window.history);
  const [cityTrip, setCityTrip] = useState(null);
  const [cityReopen, setCityReopen] = useState(''); // the page whose full-screen city opens again
  const cityHas = { arcade: arcadeOn, chat: arcadeOn || (!!arcadeConv && sidebarOn.includes('chat')), lab: sidebarOn.includes('shifts'), adopt: sidebarOn.includes('market') };
  const cityGo = useRef(() => {});
  cityGo.current = (where, { full = false, game = '' } = {}) => {
    const to = tripTo(where, cityHas);
    if (to !== view) {
      const trip = { view, full, top: scrollRef.current?.scrollTop || 0, to };
      cityWay.current.leave(trip);
      setCityTrip(trip);
    }
    if (where === 'arcade') openArcade({ tab: 'home' });
    // The chat itself (the Arcade's Lounge), not the Arcade's front page. A
    // board game opens on the front page (openGames, right after this).
    else if (where === 'chat') arcadeOn ? openArcade({ tab: game ? 'home' : 'lounge' }) : openConv('arcade');
    else if (where === 'lab') setView('shifts');
    else {
      setMarketShelf('pets');
      setView('market');
      afterDraw(() => document.getElementById('pet-adopt')?.scrollIntoView({ block: 'start' }));
    }
  };
  const cityBack = useCallback(
    (trip) => {
      if (!trip) return;
      setCityTrip(null);
      setCityReopen(trip.full ? trip.view : '');
      setView(trip.view);
      // …and as far down as the page was, once it's drawn again.
      afterDraw(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = trip.top;
      });
    },
    [setView],
  );
  useEffect(() => {
    const back = () => cityBack(cityWay.current.popped());
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [cityBack]);
  // Went somewhere else from there: that's the end of the trip.
  useEffect(() => {
    if (cityWay.current.seen(view)) setCityTrip(null);
  }, [view]);
  const cityReopened = useCallback(() => setCityReopen(''), []);
  const cityNav = useMemo(
    () => ({ arcade: cityHas.arcade, chat: cityHas.chat, lab: cityHas.lab, adopt: cityHas.adopt, go: (...a) => cityGo.current(...a), reopen: cityReopen, reopened: cityReopened }),
    [cityHas.arcade, cityHas.chat, cityHas.lab, cityHas.adopt, cityReopen, cityReopened],
  );
  // Today's "Before the event" card: the tasks page with a filter on (and the table, if asked and on).
  const showTasks = (patch = {}, mode = '') => {
    setFilters({ ...EMPTY_FILTERS, ...patch });
    const on = views.map(([v]) => v);
    setView(on.includes(mode) ? mode : on.includes(tasksMode) ? tasksMode : on.includes('board') ? 'board' : 'table');
  };
  const showParts = (filter, q = '') => {
    setPartsFilter(filter);
    setPartsQuery(q);
    setView('parts');
  };
  showPartsRef.current = showParts;
  // What's new tours (src/tour): a version's `tour` in the changelog. The
  // tour opens each screen through tourNav, and puts back the page, channel
  // and Market shelf you were on when it ends (and Help or the log, if it
  // started there).
  const setMarketShelf = (shelf) => {
    if (typeof shelf !== 'string') return;
    try {
      localStorage.setItem('market-shelf', JSON.stringify(shelf));
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new CustomEvent('market-shelf', { detail: shelf }));
  };
  const tourCan = (v) => {
    const { page, sub } = parseView(v);
    if (arcadeOn && (page === 'games' || page === 'arcade' || (page === 'chat' && sub === 'arcade'))) return true;
    if (labOn && (page === 'lablog' || (page === 'chat' && sub === 'lab-log'))) return true;
    if (page === 'chat' || page === 'games') {
      const key = page === 'games' ? 'arcade' : sub;
      if (key === 'list') return sidebarOn.includes('chat') && four;
      return sidebarOn.includes('chat') && (!key || allConvs.some((c) => c.key === key));
    }
    return sidebarOn.includes(page);
  };
  const [scoutAsk, setScoutAsk] = useState(null);
  const [robotAsk, setRobotAsk] = useState(null);
  const tourNav = useRef(() => {});
  tourNav.current = (v) => {
    const { page, sub } = parseView(v);
    if (page !== 'games') closeGames();
    // The Arcade's stops (and the old #arcade ones) open the Arcade.
    if (arcadeOn && (page === 'games' || page === 'arcade' || (page === 'chat' && sub === 'arcade'))) return openArcade({ tab: 'home' });
    // The Lab log's stop (and the old #lab-log one) open the Lab log.
    if (labOn && (page === 'lablog' || (page === 'chat' && sub === 'lab-log'))) return openLabLog({ tab: 'days' });
    if (page === 'chat' || page === 'games') {
      // 'chat:list' is 4.0's list of chats (on a phone, the Chat page itself).
      const list = page === 'chat' && sub === 'list';
      if (!list) setChatChannel(page === 'games' ? 'arcade' : sub || chatChannel);
      setChatHome(list);
      setView('chat');
      if (page === 'games') openGames();
    } else {
      if (page === 'market' && sub) setMarketShelf(sub);
      openPage(page, page === 'tasks' || page === 'scout' || page === 'robot' ? sub : '', true);
    }
  };
  const tourPrefetch = (v) => TOUR_PREFETCH[parseView(v).page]?.().catch(() => {});
  // 'winter' (4.0's winter steps): only in season, with themes on.
  const tourOn = (f) => (f === 'winter' ? four && winter.season && controls.isOn('themes') : controls.isOn(f));
  const stepsFor = (entry) => (entry?.tour ? cleanTour(entry, tourSteps(entry.tour, { four, gate: entry.gate, isOn: tourOn, canView: tourCan })) : []);
  const [tour, setTour] = useState(null); // { version, steps, n, at }
  const tourBack = useRef(null);
  // at: the step to start on (a picture on the welcome sheet). part: '' the
  // short start (4.0's four stops; another version's whole tour), 'all', or a
  // chapter by page; the last two are only in Help.
  const startTour = (version, from = '', at = 0, part = '') => {
    const entry = myLog.find((v) => v.version === version);
    const every = stepsFor(entry);
    const chapter = part && part !== 'all' ? chaptersOf(every).find((c) => c.id === part) : null;
    const steps = chapter ? chapter.steps : part === 'all' ? chaptersOf(every).flatMap((c) => c.steps) : startSteps(entry, every);
    if (!steps.length) return setToast({ text: 'Nothing new to show on this device right now.' });
    let shelf = null;
    try {
      shelf = JSON.parse(localStorage.getItem('market-shelf'));
    } catch {
      /* storage unavailable */
    }
    tourBack.current = { view, chat: chatChannel, chatHome, shelf, from, top: scrollRef.current?.scrollTop || 0, tasksTab };
    setShowHelp(false);
    setShowLog(false);
    setPhoneSheet(null);
    setMeMenu(false);
    setTour({ version, steps, part, fresh: from === 'fresh', chapter: chapter?.label || '', short: !part && steps.length < every.length, n: Date.now(), at: Number.isInteger(at) && at > 0 && at < steps.length ? at : 0 });
  };
  // The tour puts the screen back while its finish card (or fade) is still
  // up, so the screen they were on is there when the dim lifts; ending it
  // puts it back too, if that hasn't happened yet.
  const restoreTour = useCallback(() => {
    const back = tourBack.current;
    tourBack.current = null;
    closeGames();
    if (!back) return;
    setMarketShelf(back.shelf);
    setChatChannel(back.chat);
    setChatHome(back.chatHome !== false);
    setView(back.view);
    if (back.tasksTab) setTasksTab(back.tasksTab);
    // …and where it was scrolled to (the tour scrolled the page, and every
    // page shares the one scroll box), once that page is drawn again.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = back.top || 0;
      }),
    );
    if (back.from === 'log') setShowLog(true);
    if (back.from === 'help') setShowHelp(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setChatChannel, setView]);
  const endTour = useCallback(() => {
    restoreTour();
    setTour(null);
  }, [restoreTour]);
  // After an update: a version with a tour gets the welcome sheet instead of
  // the text card (versions without one keep the card).
  const tourOffer = whatsNew ? tourVersion(whatsNew) : null;
  const offerSteps = tourOffer ? stepsFor(tourOffer).length : 0;
  // Help's tour: the newest one you can see, whole or a chapter at a time.
  const helpTourOf = latestTour(myLog);
  const helpTour =
    helpTourOf && stepsFor(helpTourOf).length
      ? {
          stops: stepsFor(helpTourOf).length,
          chapters: chaptersOf(stepsFor(helpTourOf)).map((c) => ({ id: c.id, label: c.label, stops: c.steps.length })),
          run: (part = 'all') => startTour(helpTourOf.version, 'help', 0, part),
          // The page tips, from the start again.
          tips: () => {
            setTipsSeen((t) => ({ ...t, start: Date.now() }));
            setToast({ text: 'Each page shows its tip again the next time you open it.' });
          },
        }
      : null;
  // 4.0's first-open flow (src/firstOpen.js): Welcome or "4.0 is here", Pick
  // your look, notifications, the lab location check, then the tour, as one
  // flow with "Step 2 of 5" on each card. Once per person: what was answered
  // on another device counts here too (seen.js), all but the phone's own questions.
  const brandNew = who === 'new';
  const flowRec = useMemo(() => withAccount(firstRec, allSeen.flow), [firstRec, allSeen.flow]);
  const lookDue = who !== 'wait' && !lookSettling && pickerDue({ four, themesOn: controls.isOn('themes'), preview: !!actor.preview, day: winter.day, record: allSeen.look });
  const upgrading = who === 'known' && isNewer('4.0.0', seen);
  const flow = inFlow({ four, preview: !!actor.preview, held: who === 'wait', rec: flowRec, newHere: brandNew, upgrading });
  // Whether the phone has been asked for its location yet (only asked about
  // when the lab location check is on; asking it here never shows a prompt).
  const [locPerm, setLocPerm] = useState(undefined);
  useEffect(() => {
    if (!locOn || !flow) return undefined;
    let live = true;
    locationPermission().then((p) => live && setLocPerm(p));
    return () => {
      live = false;
    };
  }, [locOn, flow]);
  // The tour at the end: what's new for someone upgrading, the newest tour for someone new.
  const flowTour = offerSteps > 0 ? tourOffer : helpTourOf && stepsFor(helpTourOf).length ? helpTourOf : null;
  const due = flowDue({ flow, rec: flowRec, newHere: brandNew, upgrading, lookDue, push: pushStatus, locOn, locPerm, offer: !!flowTour });
  // Controls say whether this person has 4.0: until they're in, What's new
  // could be the wrong one, and it flashed up before 4.0's first step.
  const switchesIn = controlsIn || loadWaitOver;
  const ready = flowReady({ flow, settingsIn: settingsIn || loadWaitOver, locOn, locPerm });
  const flowShown = useRef(new Set());
  const plan = flowPlan(due, flowShown.current);
  const finishStep = (id) => {
    // The page tips begin once the first open is over (not for someone who
    // finished it before there were any).
    if (id === 'tour' && !allSeen.flow?.tour && !allSeen.tips?.start) setTipsSeen((t) => ({ ...t, start: Date.now() }));
    setFirstRec((r) => markDone(withAccount(r, allSeen.flow), id));
  };
  useEffect(() => {
    if (ready && flowOver({ flow, rec: flowRec, due })) finishStep('tour');
  });
  // One pop-up at a time (gateQueue.js has the order). Each keeps its own
  // conditions; the queue only decides which one is up.
  const { gate, gated } = useGateQueue({
    reset: !!resetRequest,
    opened: !!labLog || (four && catchOpen),
    welcome: brandNew && ready && switchesIn,
    hello: due.hello && !brandNew && ready,
    // Waits like step 1 does, or it flashed up first (and took the look as it was before yours was in).
    look: lookDue && ready,
    notify: due.notify && ready,
    locate: due.locate && ready,
    checkin: !!pendingCheckin,
    poll: !!pendingPoll,
    lablog: !!owedDay || (four && catchUpMust.length > 0),
    location: locAsk && locOn && !!myShiftId,
    // The coin season card waits until the first-open flow is over.
    season: showSeasonCard && !tour && controls.isOn('coins') && !flow && switchesIn,
    whatsnew: (whatsNew?.length > 0 || due.tour) && ready && switchesIn && !showLog && !tour,
  });
  // The launch film: over everything here, once those are out of the way.
  const film = useFilm({
    store,
    actor,
    four,
    doc: controlsDoc,
    known: who !== 'wait',
    here: filmSeen,
    account: accountSeen.film,
    flow,
    tour: !!tour,
    gate,
    onSeen: sawFilm,
  });
  // Offline the account's own copy never comes, but someone who has used the
  // app here before has no welcome waiting.
  const newYear = useNewYear({
    known: who !== 'wait' || usedHere({ version: seenVersion, flow: firstRec }),
    preview: !!actor.preview,
    flow,
    tour: !!tour,
    gate,
    seen: newYearSeen,
    seenNow: newYearSeenNow,
    onSeen: sawNewYear,
  });
  useTopDim(four || !!newYear);
  // Pick your look: how everything was when it opened ("Keep my current look"
  // puts it back, and it's what "Current" means). Kept on this device until
  // it's answered, so closing the app in the middle loses nothing (myLook.js).
  const before = myLook.rec?.before || null;
  const lookBefore = useMemo(() => {
    const look = before ? { ...myLook.look, palette: before.palette, season: before.season, theme: before.theme } : myLook.look;
    return { look, winter: activeLook({ four, themesOn: controls.isOn('themes'), day: winter.day, palette: look.palette, choice: look.season }) };
  }, [before, myLook.look, four, controls, winter.day]);
  useEffect(() => {
    if (actor.preview) return;
    if (gate === 'look' && !before) myLook.setRec((r) => (r?.before ? r : opened(r, myLook.look)));
    // Answered on another device while it was open here.
    else if (before && !lookDue) {
      myLook.show(lookBefore.look);
      myLook.setRec(({ before: _b, ...r }) => r);
    }
  });
  // Which flow step is up, and "Step 2 of 5" for it (only while in the flow).
  const flowId = !flow ? null : { welcome: 'hello', hello: 'hello', look: 'look', notify: 'notify', locate: 'locate', whatsnew: due.tour ? 'tour' : null }[gate] || null;
  if (flowId) flowShown.current.add(flowId);
  const flowStep = flowId ? stepOf(flowPlan(due, flowShown.current), flowId) : null;
  adsQuiet.current = gated;
  // One small tip the first time you open a page (tour/chapters.js). Not on
  // the page a pop-up or the tour just left you on: the next time you're there.
  const tipBusy = !!gate || !!tour || flow || who !== 'known' || !!actor.preview || !four;
  const tipHold = useRef('');
  const tipAt = `${page}|${view === 'chat' && phone && chatHome ? 'list' : ''}`;
  if (gate || tour || flow) tipHold.current = tipAt;
  else if (tipHold.current && tipHold.current !== tipAt) tipHold.current = '';
  const tipSteps = !tipBusy && !tipHold.current && helpTourOf?.version === '4.0.0' ? tipsFor(page, stepsFor(helpTourOf), allSeen.tips) : [];
  const [chatAsk, setChatAsk] = useState(null);
  // The sidebar can fold to a strip of icons (remembered on this device).
  const [sidebarRail, setSidebarRail] = useLocalStorage('sidebar-rail', false);
  // 4.0 chat on an iPad or a small window: the list of chats is a column of
  // its own, so the sidebar folds to its strip while Chat is open (unfold it
  // and it stays open until you leave this page).
  const narrowChat = useMedia('(max-width: 1180px)');
  const [chatUnrail, setChatUnrail] = useState(false);
  const autoRail = four && view === 'chat' && narrowChat && !phone && !chatUnrail && !sidebarRail;
  useEffect(() => {
    if (view !== 'chat') setChatUnrail(false);
  }, [view]);
  const clearChatAsk = useCallback(() => setChatAsk(null), []);
  // "Request a pet" in the Market's Pets tab files a normal feature request.
  const petReq = useMemo(
    () => ({
      requests,
      me: actor.name,
      owner: REQUESTS_TO,
      on: controls.isOn('requests'),
      add: (text) => api.addRequest(text),
      vote: (id) => api.voteRequest(id, 'up'),
      // /request idea cards in chat: 👍 and Open in Feature requests.
      voteAs: (id, v) => api.voteRequest(id, v),
      openList: (id) => setShowRequests(id || true),
    }),
    [requests, actor.name, controls, api],
  );
  // Your coins in the top right (off when team management switches coins off).
  const coinPill =
    controls.isOn('coins') && tasks && coinsSeen.shifts && coinsSeen.ledger && coinsSeen.bank && coinsIn ? (
      <CoinPill balance={shownWallet.balance} ready onOpen={() => setCoinsOpen(true)} />
    ) : null;
  // 4.0's header rule (title, shift timer, bell, avatar): the coin pill only on
  // Today and Market (and in the You sheet). Before 4.0, on every page.
  const headCoins = coinPillOn({ four, view }) ? coinPill : null;
  const frame = (inner) =>
    phone ? (
      <div className="shell phone-shell">
        {null}
        <div className="shell-main" key={four ? 'page' : 'phone'}>
          {inner}
        </div>
      </div>
    ) : (
      <div className={`shell${four ? ' v4' : ''}`}>
        <Sidebar
          on={sidebarOn}
          page={page}
          setPage={openPage}
          convs={convs}
          currentConv={currentConv}
          unread={chatUnread}
          onOpenConv={openConv}
          four={four}
          arcade={arcadeOn ? { count: arcadeCount, onOpen: () => openArcade({ tab: 'home' }) } : null}
          wrapped={wrapped.on ? { onOpen: wrapped.show } : null}
          counts={{ lablog: labCount }}
          onNewDm={() => {
            setView('chat');
            setChatAsk({ type: 'dm', n: Date.now() });
          }}
          onChatAsk={(ask) => {
            if (ask.channel) setChatChannel(ask.channel.key);
            setView('chat');
            setChatAsk({ ...ask, n: Date.now() });
          }}
          onRequestChannel={requestsOn ? () => setChanDlg('request') : null}
          chanWaiting={chanWaiting}
          isManager={actor.admin}
          myOpen={myOpenTasks.length}
          joining={joinRequests.length}
          actor={actor}
          dmsOn={controls.isOn('dms')}
          topRight={
            <>
              {!myShift && shiftButton}
              {inboxButton}
            </>
          }
          shiftRow={myShift && shiftButton}
          live={myShift ? { shifts: true } : null}
          me={meChip}
          onLogo={() => controls.isOn('catParty') && setCat(true)}
          rail={sidebarRail || autoRail}
          onToggleRail={() => (autoRail ? setChatUnrail(true) : setSidebarRail(!sidebarRail))}
        />
        {/* (4.0: turning a phone on its side keeps the page as it was, and what's being written on it.) */}
        <div className="shell-main" key={four ? 'page' : 'wide'}>
          {inner}
        </div>
      </div>
    );
  const tasksBoth = views.some(([id]) => id === 'board') && views.some(([id]) => id === 'table');
  // Phones: Table is a layout of the Tasks tab (switched in the toolbar), not a tab of its own.
  const phoneTabs = tasksBoth ? views.filter(([id]) => id !== 'table') : views;
  // 4.0: Milestones is a tab of Tasks, so the Tasks tab stays lit there.
  const phoneTab = tasksBoth && view === 'table' ? 'board' : four && view === 'milestones' && phoneTabs.some(([id]) => id === 'board' || id === 'table') ? phoneTabs.find(([id]) => id === 'board' || id === 'table')[0] : view;
  // Milestones is a tab at the top of Tasks (4.0), so More doesn't list it again.
  const taskTabHere = phoneTabs.some(([id]) => id === 'board' || id === 'table');
  const openPhoneTab = (id) => ((tasksBoth && id === 'board') || (four && (id === 'board' || id === 'table')) ? openPage('tasks') : setView(id));
  const layoutSeg = (small) => (
    <div className={`seg seg-fit${small ? ' seg-icons' : ''}`} role="tablist" aria-label="Layout">
      {[
        ['board', 'Board'],
        ['table', 'Table'],
      ].map(([id, label]) => (
        <button
          key={id}
          role="tab"
          aria-selected={view === id}
          aria-label={small ? label : undefined}
          title={small ? label : undefined}
          className={view === id ? 'on' : ''}
          onClick={() => {
            setTasksMode(id);
            setView(id);
          }}
        >
          <Icon name={id} size={16} />
          {!small && label}
        </button>
      ))}
    </div>
  );
  const setLF = (patch) => setListFilters({ q: '', subteam: '', priority: '', person: '', ...listFilters, ...patch });
  const listFilterCount = [listFilters.subteam, listFilters.priority, tasksTab === 'team' && listFilters.person].filter(Boolean).length;
  const listFilterControls = (
    <>
      {tasksTab === 'team' && (
        <select className="filter" value={listFilters.person || ''} onChange={(e) => setLF({ person: e.target.value })} aria-label="Person">
          <option value="">Everyone</option>
          <option value="__none">No one yet</option>
          {roster.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      )}
      <select className="filter" value={listFilters.subteam || ''} onChange={(e) => setLF({ subteam: e.target.value })} aria-label="Subteam">
        <option value="">All subteams</option>
        {SUBTEAMS.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <select className="filter" value={listFilters.priority || ''} onChange={(e) => setLF({ priority: e.target.value })} aria-label="Priority">
        <option value="">Any priority</option>
        {PRIORITIES.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </select>
      {listFilterCount > 0 && (
        <button className="link-btn" onClick={() => setLF({ subteam: '', priority: '', person: '' })}>
          Clear
        </button>
      )}
      {trash.length > 0 && (
        <button className="chip trash-chip" onClick={() => setShowTrash(true)}>
          Recently deleted ({trash.length})
        </button>
      )}
    </>
  );
  // 4.0: one tab row with words, Mine · Team · Board · Milestones, and a
  // search icon at its end that opens the search field (Filter is inside it).
  const tasksSeg = (
    <div className={`tk-seg-row${taskSearch ? ' searching' : ''}`}>
      <div className="seg tk-seg" role="tablist" aria-label="Tasks view" data-tour="tasks-mine">
        {tasksTabs({ milestones: sidebarOn.includes('milestones') }).map(([id, label]) => {
          const on = id === 'milestones' ? view === 'milestones' : view !== 'milestones' && tasksTab === id;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              className={`${on ? 'on' : ''}${id === 'milestones' ? ' tk-ms-tab' : ''}`}
              onClick={() => (id === 'milestones' ? setView('milestones') : (setTasksTab(id), view === 'milestones' && openPage('tasks', id)))}
            >
              {label}
              {id === 'milestones' && msDot && <span className="tk-ms-dot" role="img" aria-label="(a suggestion)" />}
            </button>
          );
        })}
      </div>
      {view !== 'milestones' && (
        <button
          className={`icon-btn tk-search-btn${taskSearch ? ' on' : ''}`}
          onClick={() => setTaskSearch(!taskSearch)}
          aria-label={taskSearch ? 'Close search' : 'Search and filter'}
          aria-expanded={taskSearch}
        >
          <Icon name={taskSearch ? 'cross' : 'search'} size={20} />
          {!taskSearch && (tasksTab === 'board' ? filters.q || filterCount : listFilters.q || listFilterCount) ? <span className="tk-search-dot" aria-hidden="true" /> : null}
        </button>
      )}
      {/* Milestones has no search: the same room, so the tab row keeps its width across tabs. */}
      {view === 'milestones' && <span className="tk-search-btn tk-search-room" aria-hidden="true" />}
    </div>
  );
  // 4.0: the search field the tab row's search icon opens, with Filter inside it
  // (Mine and Team: their own search and filters; Board: the board's, and on a
  // phone the Board / Table switch).
  const boardTab = tasksTab === 'board';
  const fourSearch = taskSearch && (
    <div className={`tk-search${phone ? ' phone' : ''}`}>
      <div className="tk-search-field">
        <Icon name="search" size={18} />
        <input
          className="tk-search-input"
          type="search"
          // The person tapped search to type: the keyboard comes up.
          autoFocus
          placeholder="Search tasks"
          aria-label="Search tasks"
          value={(boardTab ? filters.q : listFilters.q) || ''}
          onChange={(e) => (boardTab ? setF({ q: e.target.value }) : setLF({ q: e.target.value }))}
        />
        {phone ? (
          <button
            className={`chip tk-filter-in${(boardTab ? filterCount : listFilterCount) ? ' on' : ''}`}
            onClick={() => setPhoneSheet(boardTab ? 'filters' : 'listFilters')}
          >
            <Icon name="filter" size={16} /> {(boardTab ? filterCount : listFilterCount) ? `Filter · ${boardTab ? filterCount : listFilterCount}` : 'Filter'}
          </button>
        ) : (
          <span className="filters-wrap">
            <button
              className={`chip tk-filter-in${(boardTab ? filterCount : listFilterCount) || filtersOpen ? ' on' : ''}`}
              onClick={() => setFiltersOpen(!filtersOpen)}
              aria-expanded={filtersOpen}
            >
              <Icon name="filter" size={16} /> {(boardTab ? filterCount : listFilterCount) ? `Filter · ${boardTab ? filterCount : listFilterCount}` : 'Filter'}
            </button>
            {filtersOpen && (
              <Popover wrap=".filters-wrap" className="filters-pop" onClose={() => setFiltersOpen(false)}>
                {boardTab ? filterControls : listFilterControls}
              </Popover>
            )}
          </span>
        )}
      </div>
      {boardTab && phone && tasksBoth && layoutSeg(true)}
      {boardTab && trash.length > 0 && (
        <button className="chip trash-chip pill-nowrap" onClick={() => setShowTrash(true)}>
          Recently deleted ({trash.length})
        </button>
      )}
    </div>
  );
  const pageTitle = taskView ? 'Tasks' : view === 'team' ? 'Roster' : views.find(([id]) => id === view)?.[1];
  // Pages with their own title (.ms-header) keep it; it's styled as the page title.
  const pageHead =
    phone || !['board', 'table', 'team', 'robot'].includes(view) || (four && view === 'robot') ? null : (
      <header className="page-head">
        <PageTitle>{pageTitle}</PageTitle>
        {taskView && (
          <p className="page-sub">
            {tasks ? `${tasks.filter((t) => t.status !== 'done').length} open` : ''}
            {myOpenTasks.length ? ` · ${myOpenTasks.length} yours` : ''}
          </p>
        )}
        <span className="spacer" />
        {taskView && tasksBoth && (!four || tasksTab === 'board') && layoutSeg(false)}
        {taskView && !four && (
          <button className="btn primary" onClick={() => setNewTask({ status: 'todo' })}>
            <Icon name="plus" size={16} /> New task
          </button>
        )}
      </header>
    );
  // Your menu (sidebar, or the You sheet on a phone): who you are, the few
  // things you use, Controls for Asher, and Appearance in its own window.
  const themeName = winter.on
    ? `${winter.lookDef.label} · ${LEVELS.find((lv) => lv.id === winter.level)?.label}`
    : !controls.isOn('themes') || palette === 'classic'
      ? 'Classic'
      : palette === 'profile'
        ? 'My profile'
        : palette === 'custom'
          ? 'Custom'
          : PALETTES.find((x) => x.id === palette)?.label || 'Classic';
  // Everything in your menu returns to the menu when it's closed (✕, Escape,
  // Cancel, Save), like going back on a phone.
  const meBody = (close, onPhone) => {
    const reopen = onPhone ? () => setPhoneSheet('me') : () => setMeMenu(true);
    const go = (child, open, value) => () => {
      close();
      openFrom(child, value, reopen);
      open();
    };
    return four ? meList4(close, onPhone, go) : meList(close, onPhone, go);
  };
  // 4.0's You: your card, three big tiles (Appearance with a little picture of
  // your look, Notifications, Jackson coins), then short grouped lists. The
  // money and owner rows (Casino reports, Bank loans, Controls, Usage) are the
  // same rows for the same people as before, last.
  const lookPic = winter.on ? (
    <LookPreview look={winter.look} t={winter.lookDef} level={winter.level} year={seasonYear(winter.day)} />
  ) : (
    <LookPreview
      t={
        !controls.isOn('themes') || palette === 'classic'
          ? PALETTES[0]
          : palette === 'custom'
            ? { accent: customTheme.colors?.[0], colors: customTheme.colors || CUSTOM_DEFAULT.colors, tint: 22 }
            : palette === 'profile'
              ? { accent: profileTheme.colors[0], colors: profileTheme.colors, tint: 22 }
              : PALETTES.find((x) => x.id === palette) || PALETTES[0]
      }
    />
  );
  const meList4 = (close, onPhone, go) => {
    const coinsOn = controls.isOn('coins');
    const wrappedRow = actor.admin && !!store.wrapped;
    const everyoneRow = !!actor.admin && coinsOn && !!api.coinCheck;
    const ownerRows = (ownsReports && coinsOn) || isOwner || wrappedRow || everyoneRow;
    // One row: its words, how many wait, and the arrow every row that opens a page has.
    const row = (label, onClick, waiting = 0) => (
      <button onClick={onClick}>
        {label}
        {waiting > 0 && <span className="me-badge">{waiting}</span>}
        <Icon name="chevron" size={16} />
      </button>
    );
    return (
      <div className="me4">
        <button className="me4-card" onClick={go('card', () => setProfileFor(actor.name), actor.name)}>
          <Avatar name={actor.name} size={48} />
          <span className="grow">
            <b>{actor.name}</b>
            <span>View profile</span>
          </span>
          <Icon name="chevron" size={16} />
        </button>
        <div className={`me4-tiles${coinsOn ? '' : ' two'}`}>
          <button className="me4-tile" onClick={go('appearance', () => setAppearanceOpen(true))}>
            <span className="me4-look">{lookPic}</span>
            <b>Appearance</b>
            <small>{themeName}</small>
          </button>
          <button className="me4-tile" onClick={go('notifications', () => setNotifyPage(true))} data-tour="me-notify">
            <span className="me4-ic" style={{ background: '#c2410c' }}>
              <Icon name="bell" size={20} />
            </span>
            <b>Notifications</b>
            <small>What reaches you</small>
          </button>
          {coinsOn && (
            <button className="me4-tile" aria-label="Jackson coins" onClick={go('coins', () => setCoinsOpen(true))}>
              <span className="me4-ic me4-ic-coin">
                <Icon name="coin" size={26} />
              </span>
              <b>Coins</b>
              <small>
                <Coins n={shownWallet.balance} max={9} />
              </small>
            </button>
          )}
        </div>
        <section className="me4-group">
          <h3>Account</h3>
          <div className="me-list">
            {row('Edit profile', go('edit', () => setEditProfileFor(actor.name), actor.name))}
            {row('Change password', go('password', () => setPasswordOpen(true)))}
            {onPhone && row('Edit tabs', go('tabs', () => setEditTabs(true)))}
            {adOrders.length > 0 && row('Orders & bookings', go('orders', () => setOrdersOpen(true)), activeOrders)}
          </div>
        </section>
        <section className="me4-group">
          <h3>Help and feedback</h3>
          <div className="me-list">
            {row('Help', go('help', () => setShowHelp(true)))}
            {controls.isOn('requests') && row(feedbackWords(four).menu, go('requests', () => setShowRequests(true)), newRequests)}
          </div>
        </section>
        {ownerRows && (
          <section className="me4-group">
            <h3>Admin</h3>
            <div className="me-list">
              {wrappedRow && row('Season Wrapped', go('wrappedAdmin', () => setWrappedPage(true)))}
              {everyoneRow &&
                row(
                  'Everyone’s coins',
                  go('coins', () => {
                    setCoinsTab('everyone');
                    setCoinsOpen(true);
                  }),
                )}
              {ownsReports && coinsOn && row('Casino reports', go('disputes', () => setDisputesOpen(true)), openDisputes)}
              {isOwner && coinsOn && row('Bank loans', go('coins', () => openLoans(null, true)), loans.bankWaiting)}
              {isOwner && row('Controls', go('controls', () => setControlsPage(true)))}
              {isOwner && store.usage && row('Usage', go('usage', () => setUsagePage(true)))}
            </div>
          </section>
        )}
        <button
          className="link-btn me-switch"
          onClick={askSwitch}
        >
          Switch user
        </button>
      </div>
    );
  };
  const meList = (close, onPhone, go) => (
    <>
      <button className="me-who" onClick={go('card', () => setProfileFor(actor.name), actor.name)}>
        <Avatar name={actor.name} size={40} />
        <span className="grow">
          <b>{actor.name}</b>
          <span>View profile</span>
        </span>
        <Icon name="chevron" size={16} />
      </button>
      <div className="me-list">
        <button onClick={go('edit', () => setEditProfileFor(actor.name), actor.name)}>Edit profile</button>
        {controls.isOn('coins') && (
          <button onClick={go('coins', () => setCoinsOpen(true))}>
            Jackson coins{' '}
            <span className="me-coins">
              <Coins n={shownWallet.balance} />
            </span>
          </button>
        )}
        {controls.isOn('requests') && (
          <button onClick={go('requests', () => setShowRequests(true))}>
            {feedbackWords(four).menu} {newRequests > 0 && <span className="me-badge">{newRequests}</span>}
          </button>
        )}
        {adOrders.length > 0 && (
          <button onClick={go('orders', () => setOrdersOpen(true))}>
            Orders & bookings {activeOrders > 0 && <span className="me-badge">{activeOrders}</span>}
          </button>
        )}
        <button onClick={go('appearance', () => setAppearanceOpen(true))}>
          Appearance
          <span className="me-value">
            {theme === 'dark' ? 'Dark' : theme === 'light' ? 'Light' : 'Auto'} · {themeName}
          </span>
        </button>
        {four && (
          <button onClick={go('notifications', () => setNotifyPage(true))} data-tour="me-notify">
            Notifications
          </button>
        )}
        {onPhone && <button onClick={go('tabs', () => setEditTabs(true))}>Edit tabs</button>}
        <button onClick={go('help', () => setShowHelp(true))}>Help</button>
        <button onClick={go('password', () => setPasswordOpen(true))}>Change password</button>
        {ownsReports && controls.isOn('coins') && (
          <button onClick={go('disputes', () => setDisputesOpen(true))}>
            Casino reports {openDisputes > 0 && <span className="me-badge">{openDisputes}</span>}
          </button>
        )}
        {isOwner && controls.isOn('coins') && (
          <button onClick={go('coins', () => openLoans())}>
            Bank loans {loans.bankWaiting > 0 && <span className="me-badge">{loans.bankWaiting}</span>}
          </button>
        )}
        {isOwner && <button onClick={go('controls', () => setControlsPage(true))}>Controls</button>}
        {isOwner && store.usage && <button onClick={go('usage', () => setUsagePage(true))}>Usage</button>}
      </div>
      <button
        className="link-btn me-switch"
        onClick={askSwitch}
      >
        Switch user
      </button>
    </>
  );
  const meChip = (
    <div className="user-chip me-wrap">
      <button
        className={`me-chip${meMenu ? ' on' : ''}`}
        onClick={() => setMeMenu(!meMenu)}
        aria-label={newRequests ? `You: ${newRequests} new ${four ? 'feedback' : 'feature requests'}` : 'You: profile, ideas, help, theme'}
        aria-expanded={meMenu}
      >
        <Avatar name={actor.name} size={28} own />
        <span className="user-name">{actor.name}</span>
        <Icon name="more" size={18} className="me-more" />
        {newRequests > 0 && <span className="bell-badge">{newRequests > 9 ? '9+' : newRequests}</span>}
      </button>
      {meMenu && <MeMenu onClose={() => setMeMenu(false)}>{meBody(() => setMeMenu(false))} </MeMenu>}
    </div>
  );
  return (
    <Contexts people={peopleCtx} lab={labCtx} lottery={lottery} jackpot={jackpot} controls={controls} market={market} daily={dailyCtx} petReq={petReq} taskKit={taskKit} city={cityNav}>
      <WinterContext.Provider value={winterShown}>
      <AdsProvider value={ads.value}>
        <XpPop />
        <div
          className={`app${view === 'chat' || view === 'robot' ? ' chat-mode' : ''}${view === 'arcade' && arcadeOn ? ' arcade-mode' : ''}${chatConvFull ? ' c4-conv' : ''}${preview ? ' previewing' : ''}`}
          style={takeoverStyle(ads.value.takeover)}
        >
          {preview && <PreviewBar as={preview.as} onExit={onExitPreview} />}
          {store.mode === 'demo' && (
            <div className="demo-banner">
              Demo mode — sample data saved only in this browser. <a href="./">Go to the real board</a> <DemoOfflineSwitch />
            </div>
          )}
          <AppBackdrop theme={activeTheme} />
          {/* Winter's world: the horizon, snow lying on things, snow falling. The holidays: light snow on Full. None of it takes a tap. */}
          {winter.look === 'winter' && !(view === 'arcade' && arcadeOn) && (
            <Suspense fallback={null}>
              <WinterDeco dark={darkNow} deco={winter.deco} moving={winter.moving} page={`${view} ${phone} ${chatConvFull}`} />
            </Suspense>
          )}
          {winter.look !== 'winter' && winter.deco.snowAll && !(view === 'arcade' && arcadeOn) && <Snowfall className="ws-screen-snow" tone={darkNow ? 'dark' : 'light'} density={0.3} count={64} speed={0.9} />}
          {/* Medium and Full: frost out of the corners (not in the Arcade: it has its own look). A holiday has its own mark in the top right one. */}
          {winter.on && winter.deco.frost && !(view === 'arcade' && arcadeOn) && <Frost dark={darkNow} page={`${view} ${phone} ${chatConvFull}`} skip={winter.look === 'winter' ? '' : 'tr'} />}
          {frame(
            <>
              {phone && !chatConvFull ? (
                <header className={`topbar phone-top${four ? ' v4-head' : ''}`}>
                  <h1 className="phone-title" onClick={() => controls.isOn('catParty') && view === 'today' && setCat(true)}>
                    {taskView
                      ? 'Tasks'
                      : view === 'team'
                        ? 'Roster'
                        : view === 'runs'
                          ? 'Match log'
                          : views.find(([id]) => id === view)?.[1] || 'Today'}
                  </h1>
                  <OfflineTag />
                  <span className="spacer" />
                  {/* 4.0: no + here (quick add at the bottom has More options). */}
                  {taskView && !four && (
                    <button className="icon-btn" onClick={() => setNewTask({ status: 'todo' })} aria-label="New task" title="New task">
                      <Icon name="plus" size={22} />
                    </button>
                  )}
                  {headCoins}
                  {shiftButton}
                  {inboxButton}
                  <button className="avatar-btn me-btn" onClick={() => setPhoneSheet('me')} aria-label="You: profile, theme, ideas, help">
                    <Avatar name={actor.name} size={34} own />
                    {newRequests > 0 && <span className="bell-badge">{newRequests > 9 ? '9+' : newRequests}</span>}
                  </button>
                </header>
              ) : null}
              {isOwner && shutdown?.on && (
                <div className="shutdown-banner" role="status">
                  <span>
                    Shut down for{' '}
                    {shutdown.people?.length
                      ? shutdown.people.length <= 3
                        ? shutdown.people.map((n) => n.split(' ')[0]).join(', ')
                        : `${shutdown.people.length} people`
                      : 'everyone but you'}
                  </span>
                  <button className="btn small-btn" onClick={() => setShutdownPage(true)}>
                    {shutdownNew ? `Chats (${shutdownNew} new)` : 'Manage'}
                  </button>
                </div>
              )}
              <TakeoverStrip />
              <AdBanner position="top" />
              {cityTrip && cityTrip.to === view && (
                <button type="button" className="city-back" onClick={() => cityBack(cityWay.current.back())}>
                  <Icon name="left" size={18} /> Back to Pet City
                </button>
              )}
              {/* Only this area scrolls; the header stays put above it. */}
              <div className="app-scroll" ref={scrollRef}>
                {/* iPad and computer: the coin pill rides at the top right of the page (a zero-height sticky slot, so no page moves). */}
                {!phone && headCoins && <div className="coin-slot">{headCoins}</div>}
                {pageHead}
                {taskView && announcement && hiddenAnnouncement !== announcement.at && (
                  <div className={`announce-banner${!four || tasksTab === 'board' ? ' board-wide' : ''}`} role="status">
                    <span className="announce-icon">
                      <Icon name="announce" size={20} />
                    </span>
                    <div className="grow">
                      <b>{announcement.by.split(' ')[0]}:</b> {announcement.text || (announcement.gif ? 'sent a GIF' : 'shared a photo')}
                    </div>
                    <button
                      className="btn small-btn"
                      onClick={() => {
                        setChatChannel('announcements');
                        setView('chat');
                      }}
                    >
                      Open
                    </button>
                    <button
                      className="icon-btn announce-dismiss"
                      aria-label="Dismiss"
                      onClick={() => {
                        // Hidden at once; marked read once the Undo runs out (read marks only go forward).
                        const at = announcement.at;
                        setHiddenAnnouncement(at);
                        undoable({
                          text: 'Announcement hidden',
                          undo: () => setHiddenAnnouncement(null),
                          gone: () => setChatRead({ ...(chatReadNow.current || {}), announcements: Math.max(chatReadNow.current?.announcements || 0, at) }),
                        });
                      }}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                )}

                {/* Milestones puts them under its own title, where Tasks has them; phones have the title in the top bar. */}
                {(taskView || (view === 'milestones' && phone && sidebarOn.includes('tasks'))) && four && tasksSeg}
                {taskView && four && fourSearch}
                {taskView && !four && (
                  <div className={`toolbar${phone ? ' phone' : ''}`}>
                    <input
                      className="search"
                      type="search"
                      placeholder={phone ? 'Search' : 'Search tasks…'}
                      value={filters.q}
                      onChange={(e) => setF({ q: e.target.value })}
                    />
                    <div className="filters">
                      <button
                        className={`chip${filters.person === '__me' ? ' on' : ''}`}
                        onClick={() => setF({ person: filters.person === '__me' ? '' : '__me' })}
                      >
                        My tasks
                      </button>
                      {phone ? (
                        <>
                          <button className={`chip${filterCount ? ' on' : ''}`} onClick={() => setPhoneSheet('filters')}>
                            Filters{filterCount ? ` · ${filterCount}` : ''}
                          </button>
                          {tasksBoth && layoutSeg(true)}
                        </>
                      ) : (
                        <span className="filters-wrap">
                          <button
                            className={`chip${filterCount || filtersOpen ? ' on' : ''}`}
                            onClick={() => setFiltersOpen(!filtersOpen)}
                            aria-expanded={filtersOpen}
                          >
                            <Icon name="filter" size={16} /> Filters{filterCount ? ` · ${filterCount}` : ''}
                            {trash.length > 0 && !filterCount ? <span className="filters-dot" aria-hidden="true" /> : null}
                          </button>
                          {filtersOpen && (
                            <Popover wrap=".filters-wrap" className="filters-pop" onClose={() => setFiltersOpen(false)}>
                              {filterControls}
                            </Popover>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {view === 'table' && (!four || tasksTab === 'board') && (
                  <div className="status-strip">
                    {STATUSES.map((s) => {
                      const on = filters.statuses.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          className={`status-count${on ? ' on' : ''}`}
                          style={{ '--c': s.color }}
                          onClick={() => setF({ statuses: on ? filters.statuses.filter((x) => x !== s.id) : [...filters.statuses, s.id] })}
                        >
                          <span className="dot" />
                          {s.short || s.label}
                          <strong>{counts[s.id]}</strong>
                        </button>
                      );
                    })}
                  </div>
                )}

                <PageAds view={view} spot="top" />
                <CantReach />
                {tasks === null ? (
                  <main className="content">
                    {tasksError ? (
                      <div className="empty-card">
                        <h2>Couldn't load tasks</h2>
                        <p className="muted">{tasksError}</p>
                        <button className="btn primary" onClick={() => location.reload()}>
                          Reload
                        </button>
                      </div>
                    ) : (
                      <p className="empty">Loading…</p>
                    )}
                  </main>
                ) : view === 'today' ? (
                  <Today
                    actor={actor}
                    tasks={tasks}
                    milestones={milestones}
                    competition={nextComp}
                    compDay={compDay}
                    onCompetitions={() => setCompsOpen(true)}
                    settings={settings}
                    matches={matches}
                    batteries={batteries}
                    checklists={checklists}
                    pinned={pinnedChecklists}
                    roster={roster}
                    joinRequests={joinRequests}
                    chanWaiting={requestsOn ? chanWaiting : 0}
                    onChannelRequests={() => setChanDlg('review')}
                    disputes={ownsReports && controls.isOn('coins') ? openDisputes : 0}
                    onDisputes={() => setDisputesOpen(true)}
                    extraLines={controls.isOn('coins') ? loanLines(loans, openLoans) : []}
                    goals={controls.v4 && controls.isOn('coins') && controls.isOn('goals') ? <GoalsCard name={actor.name} day={goalDay} docs={goalDocs} compact /> : null}
                    goalsCount={controls.v4 && controls.isOn('coins') && controls.isOn('goals') ? goalsToday(actor.name, goalDay, goalDocs) : null}
                    onGoals={() => {
                      setCoinsTab(four ? 'goals' : 'wallet'); // 4.0: their own tab
                      setCoinsOpen(true);
                    }}
                    balance={myWallet.balance}
                    api={api}
                    shifts={namedShifts}
                    runs={runs}
                    predictions={predictions}
                    myShift={myShift}
                    convs={convs}
                    unread={unread}
                    chat={chat}
                    on={sidebarOn}
                    onOpenTask={setOpenId}
                    onOpenConv={openConv}
                    onPage={openPage}
                    onNewTask={() => setNewTask({ status: 'todo', assignees: [actor.name] })}
                    onShowTasks={showTasks}
                    onShowParts={showParts}
                    parts={parts}
                    onStartShift={startMyShift}
                    onOpenShift={() => (four ? setView('shifts') : setShiftPanel(true))}
                    labCheck={labCheck}
                    onPerson={openPerson}
                    onEditProfile={() => setEditProfileFor(actor.name)}
                    onTimer={four ? () => setTimerOpen(true) : null}
                    interviewRuns={four && sidebarOn.includes('judging') ? judgeRuns.length : null}
                    needs={
                      four
                        ? {
                            wrapped: wrapped.card,
                            plan: weekPlanOn ? (
                              <WeekPlanCard
                                onDone={(n) => {
                                  setPlanHandled(weekMonday(compDay));
                                  if (n) setToast({ text: `${n} ${n === 1 ? 'task' : 'tasks'} added for this week.`, action: { label: 'Tasks', run: () => openPage('tasks', 'team') } });
                                }}
                              />
                            ) : null,
                            checkin:
                              todayCheckin && (checkinCard || answeredAll(todayCheckin, answerOf(todayCheckin, actor.name, rename))) ? (
                                <CheckinTodayCard
                                  key={todayCheckin.id}
                                  compact
                                  checkin={todayCheckin}
                                  mine={answerOf(todayCheckin, actor.name, rename)}
                                  usual={myUsual}
                                  grade={gradeOf(actor.name)}
                                  autoTimes={settings.autoShiftTimes}
                                  atLab={!!myShift && labCheck?.check?.result === 'here'}
                                  onAnswer={(a) => api.answerCheckin(todayCheckin.id, a)}
                                />
                              ) : null,
                            // Answered: a small box in Today's side column (Change is still there).
                            checkinAnswered: !!todayCheckin && answeredAll(todayCheckin, answerOf(todayCheckin, actor.name, rename)),
                            lablog:
                              cardOwed.length > 0 && !catchUpMust.length ? (
                                <LabLogCard
                                  compact
                                  owed={cardOwed}
                                  sameFor={sameFor}
                                  onLog={(day) => setLabLog({ mode: 'push', day, person: actor.name })}
                                  onSame={saveSame}
                                  onCatchUp={() => setCatchOpen(true)}
                                />
                              ) : null,
                          }
                        : null
                    }
                  />
                ) : view === 'milestones' ? (
                  <MilestonesView
                    tabs={four && !phone && sidebarOn.includes('tasks') ? tasksSeg : null}
                    milestones={milestones}
                    competitions={competitions}
                    next={nextComp}
                    compDay={compDay}
                    onCompetitions={() => setCompsOpen(true)}
                    isManager={actor.admin}
                    tasks={tasks}
                    roster={roster}
                    api={api}
                    onOpenTask={setOpenId}
                    onAddTask={(m) => setNewTask({ status: 'todo', milestoneId: m.id, subteam: m.subteam || '' })}
                    suggestion={msSuggestion}
                    onSkip={() => msSuggestion && setMsSkip([...(Array.isArray(msSkip) ? msSkip : []), msSuggestion.comp.id].slice(-20))}
                    onSuggest={async (steps) => {
                      const sg = msSuggestion;
                      if (!sg) return;
                      const id = await api.createMilestone({ title: sg.title, subteam: '', owners: [], start: sg.start, end: sg.end, notes: '', compId: sg.comp.id });
                      if (!id) return;
                      for (const title of steps) await api.create({ title, status: 'todo', priority: 'medium', assignees: [], subteam: '', dueDate: sg.end, milestoneId: id }, { quiet: true });
                      setToast({ text: `Added “${sg.title}”${steps.length ? ` with ${steps.length} ${steps.length === 1 ? 'task' : 'tasks'}` : ''}.` });
                    }}
                  />
                ) : view === 'parts' ? (
                  <div className={`parts-layout${partsConv && partsChatOpen && !four ? '' : ' no-chat'}`}>
                    <PartsView
                      initialFilter={partsFilter}
                      initialQuery={partsQuery}
                      onOpenWish={(id) => goTo(`wish:${id}`)}
                      parts={parts}
                      tasks={tasks}
                      api={api}
                      onOpenTask={setOpenId}
                      onOpenChat={partsConv ? () => openConv(partsConv.key) : null}
                      chatName={partsConv?.name}
                      chatUnread={partsConv ? unread[partsConv.key] : null}
                      chatToggle={
                        partsConv &&
                        !partsChatOpen && (
                          <button className="btn" onClick={() => setPartsChatOpen(true)}>
                            Show #{partsConv.name}
                            {unread[partsConv.key]?.count > 0 && (
                              <span className={`chat-toggle-count${unread[partsConv.key].mentions ? ' strong' : ''}`}>
                                {unread[partsConv.key].count}
                              </span>
                            )}
                          </button>
                        )
                      }
                    />
                    {/* 4.0 has a button to #parts instead of the chat itself. */}
                    {partsConv && partsChatOpen && !four && (
                      <ChatView
                        embedded
                        onCollapse={() => setPartsChatOpen(false)}
                        convs={convs}
                        current={partsConv}
                        setCurrent={(key) => {
                          setChatChannel(key);
                          setView('chat');
                        }}
                        onOpenFull={() => {
                          setChatChannel(partsConv.key);
                          setView('chat');
                        }}
                        messages={chat}
                        unread={unread}
                        readAt={chatRead || {}}
                        actor={actor}
                        isManager={actor.admin}
                        roster={roster}
                        tasks={tasks}
                        api={api}
                        teamEmoji={teamEmoji}
                        stickers={stickers}
                        typing={typingIn(partsConv.key)}
                        levelOf={levelOf}
                        setLevel={setNotifyLevel}
                        onPerson={openPerson}
                        onOpenTask={setOpenId}
                        onMakeTask={(m, c) =>
                          setNewTask({
                            status: 'todo',
                            subteam: c.subteam || '',
                            title: (m.text || m.poll?.question || 'Follow up on chat photo').replace(/\s+/g, ' ').slice(0, 90),
                            description: `From ${c.label}, ${m.by}: ${m.text || m.poll?.question || '(photo)'}`,
                          })
                        }
                      />
                    )}
                  </div>
                ) : view === 'wishlist' ? (
                  <WishlistView
                    wishes={wishes}
                    loaded={wishesIn}
                    savedCats={wishCats}
                    parts={parts}
                    actor={actor}
                    api={api}
                    focus={wishFocus}
                    onOpenPart={(p) => showParts('', p.name)}
                    tasks={tasks || []}
                    onOrder={
                      four
                        ? (w) =>
                            makeTaskFrom({
                              title: `Order ${w.name}`.slice(0, 120),
                              subteam: w.subteam || mySubteam,
                              wishId: w.id,
                              description: [w.qty > 1 ? `${w.qty} of them` : '', w.price != null ? `$${w.price} each` : '', w.url || '', w.why ? `Why: ${w.why}` : ''].filter(Boolean).join('\n'),
                            })
                        : null
                    }
                    onOpenTask={setOpenId}
                  />
                ) : view === 'checklists' ? (
                  <ChecklistsView
                    checklists={checklists}
                    api={api}
                    actor={actor}
                    isManager={actor.admin}
                    roster={roster}
                    tasks={tasks || []}
                    matches={matches}
                    settings={settings}
                    pinned={pinnedChecklists}
                    focus={checklistFocus}
                    onOpenTask={setOpenId}
                  />
                ) : view === 'arcade' ? (
                  arcadeOn ? (
                    <ArcadePage
                      actor={actor}
                      api={api}
                      roster={roster}
                      isManager={actor.admin}
                      wide={arcadeWide}
                      msgs={chat.arcade}
                      live={arcadeLive}
                      ask={arcadeAsk}
                      onLoungeShown={setArcadeLounge}
                      loungeUnread={arcadeLoungeNew}
                      lounge={
                        <ChatView
                          key="lounge"
                          lounge
                          loaded={arcadeWhole}
                          convs={convs}
                          current={arcadeConv}
                          setCurrent={(key) => (key === 'arcade' ? undefined : openConv(key))}
                          noList
                          onArcade={openArcade}
                          onToast={setToast}
                          messages={chat}
                          unread={unread}
                          readAt={chatRead || {}}
                          actor={actor}
                          isManager={actor.admin}
                          roster={roster}
                          tasks={tasks}
                          api={api}
                          teamEmoji={teamEmoji}
                          stickers={stickers}
                          typing={typingIn('arcade')}
                          levelOf={levelOf}
                          setLevel={setNotifyLevel}
                          onPerson={openPerson}
                          onOpenTask={setOpenId}
                          onMakeTask={(m, c) =>
                            setNewTask({
                              status: 'todo',
                              subteam: c.subteam || '',
                              title: (m.text || m.poll?.question || 'Follow up on chat photo').replace(/\s+/g, ' ').slice(0, 90),
                              description: `From ${c.label}, ${m.by}: ${m.text || m.poll?.question || '(photo)'}`,
                            })
                          }
                        />
                      }
                      balance={shownWallet.balance}
                      limit={maxBet(shownWallet.balance, coinCfg, controls.rules)}
                      gameLeft={arcadeGameLeft}
                      gameCap={AWARD_CAPS.game}
                      myBank={myBankDoc}
                      onShift={!!myShift}
                      coinsOn={controls.isOn('coins')}
                      jackpot={
                        jackpot ? (
                          <JackpotStrip jp={jackpot} me={actor.name} locked={buddy.mine || null} onBuy={(n) => api.play({ action: 'run', game: 'jackpot', args: [String(n)], conv: 'arcade' })} />
                        ) : null
                      }
                      week={
                        arcadeWeek && {
                          ...arcadeWeek,
                          strip: (
                            <ArcadeWeekStrip
                              bank={coinData.bank}
                              cfg={coinCfg}
                              me={actor.name}
                              onOpen={() => {
                                setCoinsTab('week');
                                setCoinsOpen(true);
                              }}
                            />
                          ),
                        }
                      }
                      board={{
                        rows: ledgerAll
                          ? ranked
                              .map((name) => ({ name, coins: (name === actor.name ? shownWallet : walletOf(name)).balance }))
                              .sort((a, b) => b.coins - a.coins)
                              .slice(0, 5)
                          : null,
                        load: loadEveryoneCoins,
                      }}
                      places={sharePlaces}
                      onCoins={(tab) => {
                        setCoinsTab(tab === 'week' ? 'week' : 'board');
                        setCoinsOpen(true);
                      }}
                      onPerson={openPerson}
                      onToast={sayToast}
                      onOpenConv={(key) => openConv(key, { focus: false })}
                      onShifts={() => setView('shifts')}
                    />
                  ) : (
                    <main className="content">
                      <p className="muted empty-note">The Arcade is off right now.</p>
                    </main>
                  )
                ) : view === 'lablog' && labOn ? (
                  <LabLogPage
                    actor={actor}
                    isManager={!!actor.admin}
                    live={labLogs || []}
                    liveReady={labLogs != null}
                    shiftsReady={!!coinsSeen.shifts}
                    liveFrom={logsFrom}
                    loadOlder={loadOlderLogs}
                    subscribeThreads={subscribeLabThreads}
                    shifts={namedShifts}
                    tasks={tasks || []}
                    roster={roster}
                    milestones={milestones}
                    rename={rename}
                    exportApi={api}
                    owed={catchUpMust.length ? [] : cardOwed}
                    sameFor={sameFor}
                    onLog={(day) => setLabLog({ mode: 'push', day, person: actor.name })}
                    onSame={saveSame}
                    onCatchUp={() => setCatchOpen(true)}
                    onEdit={(l) => setLabLog({ mode: 'edit', day: l.day, person: l.person })}
                    api={labApi}
                    mode={controlsDoc.labLog || 'required'}
                    reactionsOn={!!labConv && controls.isOn('reactions')}
                    commentsOn={!!labConv}
                    mentionsOn={controls.isOn('mentions')}
                    editingOn={controls.isOn('editing')}
                    ask={labAsk}
                    onPerson={openPerson}
                    onOpenTask={setOpenId}
                    onToast={sayToast}
                  />
                ) : view === 'chat' && !currentConv ? (
                  <main className="content">
                    <p className="muted empty-note">No channels right now.</p>
                  </main>
                ) : chatListShown ? (
                  <ChatHomePage
                    convs={convs}
                    unread={unread}
                    loaded={!currentConv || !!wholeChats[currentConv.key]}
                    last={chatLast}
                    prefs={chatPrefs}
                    setPref={setChatPref}
                    levelOf={levelOf}
                    setLevel={setNotifyLevel}
                    actor={actor}
                    isManager={actor.admin}
                    currentConv={currentConv}
                    onOpen={(key, o = {}) => openConv(key, { focus: o.focus, jump: o.jumpId })}
                    pages={[arcadeOn && 'arcade', labOn && 'lab-log'].filter(Boolean)}
                    onRequestChannel={requestsOn ? () => setChanDlg('request') : null}
                    chanWaiting={chanWaiting}
                    onReviewChannels={() => setChanDlg('review')}
                    onToast={setToast}
                    api={api}
                    roster={roster}
                    teamEmoji={teamEmoji}
                    stickers={stickers}
                    searchOn={controls.isOn('search')}
                    dmsOn={controls.isOn('dms')}
                  />
                ) : view === 'chat' ? (
                  <ChatView
                    key={four ? `c4-${chatArrive.n}` : 'chat'}
                    convs={convs}
                    current={currentConv}
                    setCurrent={(key) => (arcadeOn && key === 'arcade' ? openArcade({ tab: 'home' }) : labOn && key === 'lab-log' ? openLabLog({ tab: 'days' }) : setChatChannel(key))}
                    arcade={arcadeOn ? { count: arcadeCount, onOpen: () => openArcade({ tab: 'home' }) } : null}
                    labLog={labOn ? { count: labCount, onOpen: () => openLabLog({ tab: 'days' }) } : null}
                    onArcade={arcadeOn ? openArcade : null}
                    noList={!phone}
                    onHome={chatConvFull ? () => setChatHome(true) : null}
                    last={chatLast}
                    listPrefs={chatPrefs}
                    setListPref={setChatPref}
                    focus={chatArrive.focus}
                    jumpId={chatArrive.jump}
                    ask={chatAsk}
                    onAsked={clearChatAsk}
                    onRequestChannel={requestsOn ? () => setChanDlg('request') : null}
                    chanWaiting={chanWaiting}
                    onReviewChannels={() => setChanDlg('review')}
                    onToast={setToast}
                    arcadeTop={
                      controls.v4 && controls.isOn('coins') ? (
                        <ArcadeWeekStrip
                          bank={coinData.bank}
                          cfg={coinCfg}
                          me={actor.name}
                          onOpen={() => {
                            setCoinsTab('week');
                            setCoinsOpen(true);
                          }}
                        />
                      ) : null
                    }
                    arcadeJackpot={
                      jackpot ? (
                        <JackpotStrip jp={jackpot} me={actor.name} locked={buddy.mine || null} onBuy={(n) => api.play({ action: 'run', game: 'jackpot', args: [String(n)], conv: 'arcade' })} />
                      ) : null
                    }
                    messages={chat}
                    unread={unread}
                    readAt={chatRead || {}}
                    actor={actor}
                    isManager={actor.admin}
                    roster={roster}
                    tasks={tasks}
                    api={api}
                    teamEmoji={teamEmoji}
                    stickers={stickers}
                    typing={typingIn(currentConv.key)}
                    levelOf={levelOf}
                    setLevel={setNotifyLevel}
                    onPerson={openPerson}
                    onOpenTask={setOpenId}
                    onMakeTask={(m, c) =>
                      setNewTask({
                        status: 'todo',
                        subteam: c.subteam || '',
                        title: (m.text || m.poll?.question || 'Follow up on chat photo').replace(/\s+/g, ' ').slice(0, 90),
                        description: `From ${c.label}, ${m.by}: ${m.text || m.poll?.question || '(photo)'}`,
                      })
                    }
                  />
                ) : view === 'robot' ? (
                  <Suspense
                    fallback={
                      <main className="content" data-loading>
                        <p className="empty">Loading the 3D viewer…</p>
                      </main>
                    }
                  >
                    {four ? (
                      <Robot2
                        robot={robot}
                        tasks={tasks || []}
                        parts={parts || []}
                        actor={actor}
                        rename={rename}
                        api={api}
                        phone={phone}
                        ask={robotAsk}
                        onOpenTask={setOpenId}
                        onOpenPart={(p) => showParts('', p.name)}
                        onMakeTask={makeTaskFrom}
                      />
                    ) : (
                      <RobotView
                        robot={robot}
                        tasks={tasks}
                        parts={parts}
                        actor={actor}
                        isManager={actor.admin}
                        api={api}
                        theme={theme}
                        onOpenTask={setOpenId}
                        onMakeTask={(data) => setNewTask({ status: 'todo', ...data })}
                      />
                    )}
                  </Suspense>
                ) : view === 'shifts' ? (
                  <ShiftsView
                    shifts={shifts}
                    plans={shiftPlans}
                    actor={actor}
                    roster={roster}
                    tasks={tasks || []}
                    goal={settings.shiftGoal || 0}
                    api={api}
                    rename={rename}
                    onStartMine={startMyShift}
                    onOpenMine={() => setShiftPanel(true)}
                    // 4.0's shift card: End (the lab log first), Cancel shift in its
                    // first 2 minutes, and an auto shift's Stay later and Not going after all.
                    onEndMine={myShift ? endMyShift : null}
                    onCancelMine={cancelMyShift}
                    onNotGoingMine={notGoingMyShift}
                    onOpenTask={setOpenId}
                    checkins={upcomingCheckins}
                    inactive={inactive}
                    checkinSchedule={settings.checkinSchedule}
                    teamDays={settings.teamDays || null}
                    gradeOf={gradeOf}
                    requests={shiftRequests}
                    edits={shiftEdits}
                    runs={runs}
                    milestones={milestones}
                    autoTimes={settings.autoShiftTimes}
                    locCheck={locCheck}
                    shiftLocs={shiftLocs}
                    labCheck={labCheck}
                    myShift={myShift}
                    shiftNotes={profiles.get(actor.name)?.notify?.shifts !== 'none'}
                  />
                ) : view === 'resources' ? (
                  <ResourcesView
                    resources={resources}
                    diagram={diagram}
                    actor={actor}
                    isManager={actor.admin}
                    canEditDiagram={actor.admin || (peopleInfo.get(actor.name)?.subteams || []).includes('Electrical')}
                    api={api}
                  />
                ) : view === 'market' ? (
                  <MarketView
                    actor={actor}
                    balance={myWallet.balance}
                    roster={roster}
                    onToast={sayToast}
                    onOpenCoins={() => setCoinsOpen(true)}
                    onPlay={(t) => {
                      // The game command in #arcade, ready to send (the
                      // composer picks up the draft when it opens).
                      try {
                        setDraft('arcade', playLine(t));
                      } catch {
                        /* storage unavailable */
                      }
                      if (arcadeOn) openArcade({ tab: 'lounge' });
                      else openConv('arcade');
                    }}
                  />
                ) : view === 'learn' ? (
                  <Suspense
                    fallback={
                      <main className="content" data-loading>
                        <p className="empty">Loading…</p>
                      </main>
                    }
                  >
                    <LearnView
                      api={api}
                      isManager={actor.admin}
                      onOpenDaily={() => openConv('general')}
                      dailyToday={(rawChat.general || []).find((m) => m.id === `daily-${teamDay(Date.now())}`) || null}
                    />
                  </Suspense>
                ) : view === 'scout' ? (
                  <Suspense
                    fallback={
                      <main className="content" data-loading>
                        <p className="empty">Loading…</p>
                      </main>
                    }
                  >
                    <ScoutView actor={actor} settings={settings} matches={matches} api={api} rename={rename} onMakeTask={four ? makeTaskFrom : null} ask={scoutAsk} />
                  </Suspense>
                ) : view === 'judging' ? (
                  <Suspense
                    fallback={
                      <main className="content" data-loading>
                        <p className="empty">Loading…</p>
                      </main>
                    }
                  >
                    <JudgingView actor={actor} roster={roster} api={api} runs={judgeRuns} rename={rename} />
                  </Suspense>
                ) : view === 'outreach' ? (
                  <Suspense
                    fallback={
                      <main className="content" data-loading>
                        <p className="empty">Loading…</p>
                      </main>
                    }
                  >
                    <OutreachView actor={actor} roster={roster} api={api} rename={rename} />
                  </Suspense>
                ) : view === 'runs' ? (
                  <RunsView
                    runs={runs}
                    roster={roster}
                    api={api}
                    actor={actor}
                    predictions={predictions}
                    matches={matches}
                    batteries={batteries}
                    driveTeam={settings?.driveTeam || null}
                    onTimer={four ? () => setTimerOpen(true) : null}
                    draft={runDraft}
                    onDraftOpened={() => setRunDraft(null)}
                  />
                ) : view === 'team' ? (
                  <TeamView
                    roster={roster}
                    activity={activity}
                    joinRequests={joinRequests}
                    roles={roles}
                    tasks={tasks}
                    api={api}
                    isManager={actor.admin}
                    isOwner={ownerHere}
                    managers={managers}
                    rename={rename}
                    onPerson={openPerson}
                    me={actor.name}
                    wrapped={wrappedSeason(Date.now()) ? wrappedAdmin : null}
                  />
                ) : (
                  <main className={`content${four && tasksTab !== 'board' ? ' tk-page' : ' board-wide'}`}>
                    {four && tasksTab === 'mine' ? (
                      <MineList tasks={tasks} onOpen={setOpenId} filter={listFilter} onTeam={() => setTasksTab('team')} />
                    ) : four && tasksTab === 'team' ? (
                      <TeamList tasks={tasks} onOpen={setOpenId} filter={listFilter} onPerson={openPerson} onMine={() => setTasksTab('mine')} />
                    ) : view === 'table' ? (
                      <TableView tasks={filtered} api={api} onOpen={setOpenId} total={tasks.length} />
                    ) : (
                      <BoardView
                        phone={phone}
                        tasks={filtered}
                        milestones={milestones}
                        api={api}
                        onOpen={setOpenId}
                        onAdd={(status) => setNewTask({ status })}
                      />
                    )}
                    {/* 4.0: quick add, stuck above the bottom nav (the keyboard waits for a tap). */}
                    {four && (
                      <div className="tk-qa-bar">
                        <QuickAdd tour bar />
                      </div>
                    )}
                  </main>
                )}
                <PageAds view={view} spot="bottom" />

                {openTask && (
                  <TaskPanel
                    key={openTask.id}
                    task={openTask}
                    api={api}
                    roster={roster}
                    milestones={milestones}
                    parts={parts}
                    onClose={() => {
                      setOpenId(null);
                      goBack('task', openTask.id);
                    }}
                    onOpenChecklist={(ref) => {
                      setOpenId(null);
                      goTo(`checklist:${ref.list}/${ref.item}`);
                    }}
                  />
                )}
                {newTask && (
                  <NewTaskDialog
                    initial={newTask}
                    roster={roster}
                    milestones={milestones}
                    me={actor.name}
                    four={four}
                    mySubteam={mySubteam}
                    today={today}
                    onClose={() => {
                      setNewTask(null);
                      goBack('newtask');
                    }}
                    onCreate={async (data) => {
                      setNewTask(null);
                      clearBack();
                      await api.create(data);
                    }}
                  />
                )}
                {showTrash && (
                  <TrashDialog trash={trash} days={TRASH_DAYS} isManager={actor.admin} api={api} onClose={() => setShowTrash(false)} />
                )}
                {gate === 'welcome' && (
                  <WelcomeCard
                    name={actor.name}
                    showRobot={showRobot}
                    pushStatus={pushStatus}
                    onEnablePush={enablePush}
                    step={flowStep}
                    onClose={() => {
                      if (flow) finishStep('hello');
                      setWelcomed(true);
                      setNewHere('seen');
                    }}
                  />
                )}
                {gate === 'hello' && <HelloCard name={actor.name} step={flowStep} plan={plan.filter((id) => id !== 'hello')} onNext={() => finishStep('hello')} />}
                {gate === 'notify' && (
                  <NotifyCard
                    step={flowStep}
                    demo={pushStatus === 'demo'}
                    onTurnOn={async () => {
                      // The tap is what lets the phone ask (Safari asks only then).
                      if (pushStatus !== 'demo') await enablePush();
                      finishStep('notify');
                    }}
                    onLater={() => finishStep('notify')}
                  />
                )}
                {gate === 'locate' && (
                  <LocateCard
                    step={flowStep}
                    onCheck={() => {
                      finishStep('locate');
                      setLocAsk(false);
                      // With a shift going, this is its check; without one, the phone just asks (the reading isn't kept).
                      if (myShiftId) runLabCheck();
                      else readLocation().then(() => locationPermission().then(setLocPerm));
                    }}
                    onLater={() => {
                      finishStep('locate');
                      locSaidLater();
                    }}
                  />
                )}
                {gate === 'look' &&
                  (() => {
                    const { look: was, winter: wasOn } = lookBefore;
                    const finish = (look, picked) => myLook.setRec((r) => answeredWith(r, { look, done: pickerDone(winter.day), alone: myLook.alone, picked, best: allSeen.look }));
                    return (
                      <LookPicker
                        day={winter.day}
                        moving={winter.moving}
                        current={{ look: wasOn?.look || null, palette: was.palette, level: wasOn?.level || null, theme: was.theme }}
                        extra={was.palette === 'custom' ? { label: 'Custom', t: { accent: customTheme.colors?.[0], colors: customTheme.colors || CUSTOM_DEFAULT.colors, tint: 22 } } : was.palette === 'profile' ? { label: 'My profile', t: { accent: profileTheme.colors[0], colors: profileTheme.colors, tint: 22 } } : null}
                        apply={({ look, palette: pal, level, theme: th }) => {
                          if (look) setSeasonChoice(lookChoice(look, level, winter.day));
                          else {
                            setPalette(pal);
                            if (winter.season) setSeasonChoice(lookChoice('off', level, winter.day));
                          }
                          setTheme(th);
                        }}
                        flow={flowStep}
                        onDone={(picked) => finish(myLook.look, picked)}
                        onKeep={() => {
                          myLook.show(was);
                          finish(was, null);
                        }}
                      />
                    );
                  })()}
                {showHelp && (
                  <HelpDialog
                    isManager={actor.admin}
                    isOwner={!!isOwner}
                    showRobot={showRobot}
                    pages={helpPages}
                    loansOn={loans.cfg.on || controls.exempt}
                    onClose={() => {
                      setShowHelp(false);
                      goBack('help');
                    }}
                    onVersionLog={() => {
                      openFrom('log', undefined, () => setShowHelp(true));
                      setShowHelp(false);
                      setShowLog(true);
                    }}
                    onRequests={() => {
                      openFrom('requests', undefined, () => setShowHelp(true));
                      setShowHelp(false);
                      setShowRequests(true);
                    }}
                    tour={helpTour}
                  />
                )}
                {gate === 'whatsnew' && (offerSteps > 0 || (!whatsNew?.length && flowTour)) && (
                  <TourWelcome
                    version={offerSteps > 0 ? tourOffer : flowTour}
                    stops={startSteps(offerSteps > 0 ? tourOffer : flowTour, stepsFor(offerSteps > 0 ? tourOffer : flowTour)).length}
                    steps={startSteps(offerSteps > 0 ? tourOffer : flowTour, stepsFor(offerSteps > 0 ? tourOffer : flowTour))}
                    flow={flowStep}
                    title={flowStep ? (upgrading ? 'See what’s new' : 'Take a quick tour') : ''}
                    fresh={!!flowStep && !upgrading}
                    onStart={(at = 0) => {
                      seenNew();
                      if (flow) finishStep('tour');
                      startTour((offerSteps > 0 ? tourOffer : flowTour).version, flowStep && !upgrading ? 'fresh' : 'welcome', at);
                    }}
                    onLater={() => {
                      seenNew();
                      if (flow) finishStep('tour');
                    }}
                    onList={() => {
                      seenNew();
                      if (flow) finishStep('tour');
                      setShowLog(true);
                    }}
                  />
                )}
                {gate === 'whatsnew' && !offerSteps && whatsNew?.length > 0 && (
                  <WhatsNew
                    versions={whatsNew}
                    onClose={seenNew}
                    onFullLog={() => {
                      seenNew();
                      setShowLog(true);
                    }}
                    onRequest={api.addRequest}
                  />
                )}
                {showRequests && (
                  <RequestsDialog
                    requests={requests}
                    view={view}
                    actor={actor}
                    api={api}
                    focusId={showRequests === true ? null : showRequests}
                    onClose={() => {
                      setShowRequests(null);
                      goBack('requests');
                    }}
                    onMakeTask={(r) => {
                      const back = showRequests;
                      openFrom('newtask', undefined, () => setShowRequests(back));
                      setShowRequests(null);
                      if (r.status === 'new') api.updateRequest(r.id, { status: 'planned' });
                      setNewTask({
                        status: 'todo',
                        title: r.text.replace(/\s+/g, ' ').slice(0, 90),
                        description: `${four ? 'Feedback' : 'Feature request'} from ${r.by}:\n${r.text}`,
                      });
                    }}
                  />
                )}
                {askForm && (
                  <RequestForms
                    ask={askForm}
                    setAsk={setAskForm}
                    actor={actor}
                    roster={roster}
                    api={api}
                    channels={convs.channels}
                    channelRequests={channelRequests}
                    isOn={controls.isOn}
                  />
                )}
                {chanDlg === 'request' && requestsOn && (
                  <RequestChannelDialog
                    roster={roster}
                    actor={actor}
                    channels={convs.channels}
                    requests={channelRequests}
                    onSend={api.requestChannel}
                    onCancel={api.cancelChannelRequest}
                    onClose={() => setChanDlg(null)}
                  />
                )}
                {chanDlg === 'review' && actor.admin && requestsOn && (
                  <ChannelRequestsDialog
                    requests={channelRequests}
                    roster={roster}
                    channels={convs.channels}
                    onDecide={async (r, decision) => {
                      const res = await api.decideChannelRequest(r.id, decision);
                      if (!res?.error) setToast({ text: decision.decline ? `Declined #${r.name}.` : `#${decision.name || r.name} is ready.` });
                      return res;
                    }}
                    onNewChannel={() => {
                      setChanDlg(null);
                      setView('chat');
                      setChatAsk({ type: 'channel', n: Date.now() });
                    }}
                    onClose={() => setChanDlg(null)}
                  />
                )}
                {showLog && (
                  <VersionLogDialog
                    current={top}
                    log={myLog}
                    onClose={() => {
                      setShowLog(false);
                      goBack('log');
                    }}
                    onTour={(version) => startTour(version, 'log')}
                  />
                )}
                {cat && <CatParty onClose={() => setCat(false)} />}
                {studio && (
                  <ThemeStudio
                    value={customTheme}
                    onChange={setCustomTheme}
                    profile={myProfile}
                    profileColor={myColor}
                    upload={(file, oldPath) => api.uploadEffectImage(actor.name, file, oldPath)}
                    onClose={() => setStudio(false)}
                  />
                )}
                {gate === 'poll' && (
                  <PollGate
                    msg={pendingPoll}
                    rename={rename}
                    me={actor.name}
                    onSkip={skipInPreview?.(`poll:${pendingPoll.id}`)}
                    onVote={(ids, text) => api.votePicks('announcements', pendingPoll, ids, text)}
                    onAnswer={(text) => api.answerPoll('announcements', pendingPoll, text)}
                  />
                )}
                {(gate === 'lablog' || gate === 'opened') && four && !labLog && (catchUpMust.length > 0 || catchOpen) && (
                  <LabCatchUp
                    owed={catchUpMust.length ? catchUpMust : owedAll}
                    done={caughtUp}
                    blocking={catchUpMust.length > 0}
                    sameFor={sameFor}
                    onSame={saveSame}
                    onEdit={(day) => setLabLog({ mode: 'missing', day, person: actor.name })}
                    onClose={() => {
                      setCatchOpen(false);
                      setCaughtUp([]);
                    }}
                    onSkip={catchUpMust.length ? skipInPreview?.('lablog:catchup') : null}
                  />
                )}
                {(labLog ? gate === 'opened' : owedDay && gate === 'lablog') &&
                  (() => {
                    const st = labLog || { mode: 'missing', day: owedDay, person: actor.name };
                    const id = logId(st.day, st.person);
                    const Form = four ? QuickLogDialog : LabLogDialog;
                    return (
                      <Form
                        key={`${st.mode}-${id}`}
                        day={st.day}
                        person={st.person}
                        mine={st.person === actor.name}
                        log={(labLogs || []).find((l) => l.id === id)}
                        shift={st.shift}
                        tasks={tasks || []}
                        logs={labLogs || []}
                        shifts={namedShifts}
                        subteams={peopleCtx.infoOf(st.person).subteams}
                        hours={hoursOn(st.day, namedShifts)[st.person]}
                        mode={st.mode}
                        loadTouched={async () => {
                          const extra = st.person === actor.name ? localTouches(st.day, actor.name) : [];
                          const cloud = await (store.getLabTouches?.(st.day, st.person) || []);
                          return [...touchedOn(st.day, st.person, tasks || [], namedShifts, [...extra, ...cloud])];
                        }}
                        subscribeChips={store.subscribeLabChips ? (cb) => store.subscribeLabChips(cb) : undefined}
                        onSave={saveLabLog}
                        // A missing log has to be written (unless Asher is previewing); ending a shift can wait ("Not yet").
                        // 4.0: the catch-up list (or Today's card) is still there, so it can always close.
                        onCancel={st.mode === 'missing' && !four ? skipInPreview?.(`lablog:${st.day}`) || null : () => setLabLog(null)}
                        // Optional lab log: end the shift without one.
                        onSkip={
                          st.mode === 'end' && st.shift && controls.labLog === 'optional'
                            ? async () => {
                                await api.updateShift(st.shift.id, {
                                  note: st.shift.note || '',
                                  subteam: st.shift.subteam || '',
                                  taskIds: st.shift.taskIds || [],
                                  end: Date.now(),
                                });
                                setLabLog(null);
                                setToast({ text: 'Shift ended.' });
                              }
                            : null
                        }
                        onQuick={st.mode === 'end' && st.shift ? () => endQuickVisit(st.shift) : null}
                        onMakeTask={four && st.person === actor.name ? (data) => makeTaskFrom(data, { toast: false }) : null}
                        uploadPhoto={async (f) => store.uploadLabPhoto(await preparePhoto(f))}
                        uploadVoice={(blob, ms) => store.uploadLabVoice(blob, ms, actor)}
                        deleteVoice={(v) => store.deleteLabVoice?.(v)}
                      />
                    );
                  })()}
                {labPayoff && <LabPayoff lines={labPayoff.lines} ended={labPayoff.ended} onClose={() => setLabPayoff(null)} />}
                {labToast && <LabToast key={labToast.at} at={labToast.at} lines={labToast.lines} ended={labToast.ended} onDone={() => setLabToast(null)} />}
                {gate === 'checkin' && (
                  <CheckinGate
                    checkin={pendingCheckin}
                    initial={answerOf(pendingCheckin, actor.name, rename) || (pendingCheckin.quiet && pendingCheckin.id === todayCheckin?.id ? myUsual : null)}
                    rename={rename}
                    grade={gradeOf(actor.name)}
                    autoTimes={settings.autoShiftTimes}
                    auto={controls.v4}
                    onAnswer={(a) => api.answerCheckin(pendingCheckin.id, a)}
                    onSkip={skipInPreview?.(`checkin:${pendingCheckin.id}`)}
                  />
                )}
                {gate === 'location' && (
                  <LocationAsk
                    onCheck={() => {
                      setLocAsk(false);
                      runLabCheck();
                    }}
                    onLater={locSaidLater}
                  />
                )}
                {hiddenCoinsOn && !tour && (
                  <Overlay>
                    <HiddenCoin ask={askHiddenCoin} demo={store.mode === 'demo'} held={!!gate} />
                  </Overlay>
                )}
                {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
                {battleAsk && (
                  <BattleAsk
                    target={battleAsk}
                    actor={actor}
                    play={api.play}
                    coinsOn={controls.isOn('coins')}
                    onClose={() => setBattleAsk(null)}
                    onSent={(text) => {
                      setBattleAsk(null);
                      setProfileFor(null);
                      setFullProfileFor(null);
                      setToast({ text });
                      goTo('chat:arcade');
                    }}
                  />
                )}
                {profileFor && (
                  <ProfileCard
                    name={profileFor}
                    actor={actor}
                    tasks={tasks || []}
                    streak={streaksOf(profileFor, namedShifts)}
                    activity={actor.admin ? activity.get(profileFor) : null}
                    kudos={kudos}
                    onClose={() => {
                      const n = profileFor;
                      setProfileFor(null);
                      goBack('card', n);
                    }}
                    onEdit={() => {
                      const n = profileFor;
                      openFrom('edit', n, () => setProfileFor(n));
                      setEditProfileFor(n);
                      setProfileFor(null);
                    }}
                    onFull={() => {
                      const n = profileFor;
                      openFrom('full', n, () => setProfileFor(n));
                      setFullProfileFor(n);
                      setProfileFor(null);
                    }}
                    onMessage={async () => {
                      const key = await api.openDm([actor.name, profileFor]);
                      clearBack();
                      setProfileFor(null);
                      if (key) {
                        setChatChannel(key);
                        setView('chat');
                      }
                    }}
                  />
                )}
                {editTabs && (
                  <TabsEditor
                    grouped={four && phone}
                    all={allViews}
                    order={byRank(allViews).map(([id]) => id)}
                    hidden={hiddenTabs}
                    // 4.0: tabs for the whole team are in Controls, Tabs.
                    canHide={isOwner && !four}
                    onSave={(order, hidden) => {
                      api.saveProfile(actor.name, { tabOrder: order });
                      if (isOwner && hidden.join() !== hiddenTabs.join()) {
                        const before = hiddenTabs;
                        store.saveControls({ tabsOff: hidden }, actor);
                        if (settings.hiddenTabs?.length) api.saveSettings({ hiddenTabs: [] });
                        // Turning a tab off hides it from the whole team: offer Undo.
                        const gone = hidden.filter((id) => !before.includes(id));
                        if (gone.length) {
                          const name = (id) => ({ board: 'Tasks', runs: 'Match log' })[id] || allViews.find(([v]) => v === id)?.[1] || id;
                          undoable({
                            text: gone.length === 1 ? `${name(gone[0])} is off for everyone` : `${gone.length} tabs are off for everyone`,
                            undo: () => store.saveControls({ tabsOff: before }, actor),
                          });
                        }
                      }
                    }}
                    onClose={() => {
                      setEditTabs(false);
                      goBack('tabs');
                    }}
                  />
                )}
                {fullProfileFor && (
                  <ProfilePage
                    name={fullProfileFor}
                    actor={actor}
                    tasks={tasks || []}
                    shifts={namedShifts}
                    activity={actor.admin ? activity.get(fullProfileFor) : null}
                    joinedAt={TEAM_STARTED}
                    lastSeen={lastSeenOf(fullProfileFor)}
                    notes={notes}
                    api={api}
                    kudos={kudos}
                    onPerson={(n) => {
                      const from = fullProfileFor;
                      openFrom('full', n, () => setFullProfileFor(from));
                      setFullProfileFor(n);
                    }}
                    onOpenTask={(id) => {
                      const from = fullProfileFor;
                      openFrom('task', id, () => setFullProfileFor(from));
                      setFullProfileFor(null);
                      setOpenId(id);
                    }}
                    onEdit={() => {
                      const n = fullProfileFor;
                      openFrom('edit', n, () => setFullProfileFor(n));
                      setEditProfileFor(n);
                      setFullProfileFor(null);
                    }}
                    onMessage={async () => {
                      const key = await api.openDm([actor.name, fullProfileFor]);
                      clearBack();
                      setFullProfileFor(null);
                      if (key) {
                        setChatChannel(key);
                        setView('chat');
                      }
                    }}
                    onClose={() => {
                      setFullProfileFor(null);
                      goBack('full', fullProfileFor);
                    }}
                  />
                )}
                {kudosTo && kudos && (
                  <KudosDialog
                    to={kudosTo}
                    onClose={() => setKudosTo(null)}
                    onSend={async (text) => {
                      const r = await api.kudos({ action: 'send', to: kudosTo, text });
                      if (r?.note) return r;
                      const first = (peopleCtx.labelOf(kudosTo) || kudosTo).split(' ')[0];
                      setKudosTo(null);
                      setToast({ text: r?.already ? `You already gave ${first} kudos today` : `Kudos sent to ${first}` });
                      return r;
                    }}
                  />
                )}
                {editProfileFor && (
                  <ProfileEditor
                    name={editProfileFor}
                    actor={actor}
                    api={api}
                    tasks={tasks || []}
                    onClose={() => {
                      setEditProfileFor(null);
                      goBack('edit', editProfileFor);
                    }}
                  />
                )}
              </div>
              <AdBanner position="bottom" />
            </>,
          )}
          {ads.full &&
            (ads.full.video ? (
              <VideoAd
                key={`${ads.full.ad.id}-${ads.full.n}`}
                ad={ads.full.ad}
                n={ads.full.n}
                total={ads.full.total}
                skip={ads.value.cfg.full.skip}
                onCta={ads.value.cta}
                onNext={ads.closeFull}
              />
            ) : (
              <FullScreenAd key={`${ads.full.ad.id}-${ads.full.n}`} ad={ads.full.ad} onClose={ads.closeFull} />
            ))}
          {ads.game && <GameDialog ad={ads.game} capLeft={ads.gameCapLeft} onPrize={ads.winGame} onClose={ads.closeGame} />}
          {ads.wheel && <PrizeWheel onWin={ads.winWheel} onClose={ads.closeWheel} />}
          {ads.blockWall && (
            <AdBlockWall
              balance={myWallet.balance}
              onPay={controls.isOn('coins') ? ads.payBlock : null}
              onWatch={ads.watchBlock}
              onClose={ads.closeBlock}
            />
          )}
          {compsOpen && (
            <CompetitionsDialog
              list={competitions}
              today={compDay}
              isManager={!!actor.admin}
              four={four}
              results={settings?.pastResults || {}}
              api={api}
              onToast={sayToast}
              onClose={() => setCompsOpen(false)}
            />
          )}
          {disputesOpen && ownsReports && (
            <DisputesDialog
              list={disputes}
              api={api}
              wallet={walletOf}
              onToast={sayToast}
              onClose={() => {
                setDisputesOpen(false);
                goBack('disputes');
              }}
            />
          )}
          {coinsOpen && (
            <CoinsDialog
              disputes={myDisputes}
              goals={controls.v4 && controls.isOn('goals') ? <GoalsCard name={actor.name} day={goalDay} docs={goalDocs} /> : null}
              // Loans off (Controls, Loans): the tab is hidden unless you still have one going.
              loans={controls.isOn('coins') && (loans.cfg.on || controls.exempt || loans.live > 0) ? { ...loans, everyone: ledgerAll } : null}
              everyone={ledgerAll}
              buddy={controls.isOn('coins') ? buddy : null}
              loanFocus={loanFocus}
              onToast={sayToast}
              initialTab={coinsTab}
              actor={actor}
              wallet={shownWallet}
              roster={roster}
              ranked={ranked}
              data={coinData}
              cfg={coinCfg}
              seasons={seasons}
              onGift={(g) => api.play({ action: 'gift', ...g })}
              isManager={!!actor.admin}
              onCheck={api.coinCheck}
              onAdjust={isOwner ? (g) => api.addCoins({ type: 'grant', by: actor.name, ...g }) : undefined}
              onFix={isOwner ? api.ownerRefund : undefined}
              stale={sync.stale}
              onRefresh={() => {
                setCoinReload((n) => n + 1);
                sync.clear();
              }}
              onMarket={
                views.some(([id]) => id === 'market')
                  ? () => {
                      setCoinsOpen(false);
                      setView('market');
                    }
                  : null
              }
              onClose={() => {
                setCoinsOpen(false);
                setCoinsTab('wallet');
                setLoanFocus(null);
                goBack('coins');
              }}
            />
          )}
          {timerOpen && (
            <Suspense fallback={null}>
              <MatchTimer
                onClose={() => setTimerOpen(false)}
                onLogRun={() => {
                  setTimerOpen(false);
                  setRunDraft({ ...runFromTimer(runs, settings?.driveTeam || null, todayISO()), n: Date.now() });
                  openPage('runs');
                }}
              />
            </Suspense>
          )}
          {tipSteps.length > 0 && <PageTip key={tipAt} steps={tipSteps} onSeen={() => setTipsSeen((t) => ({ ...t, [page]: Date.now() }))} />}
          {tour && (
            <Tour
              key={tour.n}
              steps={tour.steps}
              startAt={tour.at || 0}
              nav={(v) => tourNav.current(v)}
              prefetch={tourPrefetch}
              onRestore={restoreTour}
              onEnd={endTour}
              phone={phone}
              label={tour.chapter ? `The tour: ${tour.chapter}` : `What’s new in ${shortVersion(tour.version)}`}
              finishTitle={tour.fresh ? 'That’s it!' : tour.chapter ? `That’s ${tour.chapter}!` : `That’s ${shortVersion(tour.version)}!`}
              finishText={!tour.short ? undefined : allSeen.tips?.start ? 'Other pages have one small tip the first time you open them. The full tour is in Help.' : 'The full tour, page by page, is in Help.'}
            />
          )}
          {gate === 'season' && <NewSeasonCard season={coinCfg.season} cfg={coinCfg} onClose={closeSeasonCard} />}
          {ads.splash && <TakeoverSplash ad={ads.value.takeover} />}
          {ads.couponShown && <CouponDialog coupon={ads.couponShown} onClose={ads.closeCoupon} />}
          {ads.action && (
            <AdActionDialog
              ad={ads.action}
              first={actor.name.split(' ')[0]}
              onClose={ads.closeAction}
              onPlace={api.placeAdOrder}
              onTrack={(id) => {
                ads.closeAction();
                setTrackId(id);
              }}
            />
          )}
          {ordersOpen && (
            <OrdersDialog
              orders={adOrders}
              onOpen={(id) => {
                setOrdersOpen(false);
                setTrackId(id);
              }}
              onClose={() => {
                setOrdersOpen(false);
                goBack('orders');
              }}
            />
          )}
          {trackOrder && (
            <OrderTracker
              key={trackOrder.id}
              order={trackOrder}
              ad={ads.findAd(trackOrder.adId)}
              onClose={() => setTrackId(null)}
              onCancel={() => {
                setTrackId(null);
                api.deleteAdOrder(trackOrder.id);
              }}
              onAgain={() => {
                setTrackId(null);
                ads.openAction(ads.findAd(trackOrder.adId));
              }}
            />
          )}
          {ads.submitting && (
            <SubmitAdDialog
              mine={adSubs.filter((x) => x.by === actor.name).sort((x, y) => (y.at || 0) - (x.at || 0))}
              onSubmit={api.submitAd}
              onWithdraw={api.withdrawAd}
              onUpload={api.uploadAdImage}
              onClose={ads.closeSubmit}
            />
          )}
          {ads.removing && (
            <RemoveAdsDialog
              prices={coinCfg.prices}
              balance={myWallet.balance}
              coupon={ads.coupon}
              onBuy={ads.buyRemoval}
              onClose={ads.closeRemoving}
            />
          )}
          {gate === 'reset' && <ResetGate request={resetRequest} account={(data) => store.account(data)} />}
          {passwordOpen && (
            <PasswordDialog
              account={(data) => store.account(data)}
              onClose={() => {
                setPasswordOpen(false);
                goBack('password');
              }}
            />
          )}
          {switchPopUp}
          {appearanceOpen && <AppearanceDialog
              themeMenuProps={themeMenuProps}
              nameStyle={four ? nameStyle : null}
              setNameStyle={setNameStyle}
              onClose={() => {
                setAppearanceOpen(false);
                goBack('appearance');
              }}
            />}
          {notifyPage && four && (
            <NotificationsPage
              actor={actor}
              convs={convs}
              levelOf={levelOf}
              setLevel={setNotifyLevel}
              pushStatus={pushStatus}
              onEnablePush={enablePush}
              onDisablePush={disablePush}
              shiftsOn={views.some(([id]) => id === 'shifts')}
              shiftNotes={profiles.get(actor.name)?.notify?.shifts !== 'none'}
              setShiftNotes={(on) => api.saveProfile(actor.name, { notify: { shifts: on ? 'all' : 'none' } })}
              kudosNotes={profiles.get(actor.name)?.notify?.kudos !== 'none'}
              setKudosNotes={(on) => api.saveProfile(actor.name, { notify: { kudos: on ? 'all' : 'none' } })}
              onClose={() => {
                setNotifyPage(false);
                goBack('notifications');
              }}
            />
          )}
          {wrappedPage && wrappedAdmin && (
            <WrappedAdminPage
              onClose={() => {
                setWrappedPage(false);
                goBack('wrappedAdmin');
              }}
            >
              {wrappedAdmin}
            </WrappedAdminPage>
          )}
          {usagePage && isOwner && (
            <UsagePage
              load={(req) => store.usage(req, actor)}
              commandsOff={settings.commands?.off || []}
              setCommandOff={(name, off) => {
                const was = settings.commands?.off || [];
                return api.saveSettings({ commands: { ...(settings.commands || {}), off: off ? [...new Set([...was, name])] : was.filter((n) => n !== name) } });
              }}
              onClose={() => {
                setUsagePage(false);
                goBack('usage');
              }}
            />
          )}
          {controlsPage && isOwner && (
            <ControlsPage
              doc={{ ...controlsDoc, tabsOff: hiddenTabs }}
              views={showRobot ? VIEWS : VIEWS.filter(([id]) => id !== 'robot')}
              channels={convs.everyChannel}
              people={roster.filter((n) => n !== actor.name)}
              shutdown={shutdown}
              commandsOff={(settings.commands?.off || []).length}
              ready={controlsIn}
              adsPaused={!!settings.ads?.paused}
              covered={!!shutdownPage || commandsPage || adsPage}
              onSave={(patch) => store.saveControls(patch, actor)}
              onPreview={(p) => onPreview?.(p)}
              onShutdown={() => setShutdownPage(true)}
              onCommands={() => setCommandsPage(true)}
              onAds={() => setAdsPage(true)}
              moveToArcade={store.moveToArcade ? (req) => store.moveToArcade(req, actor) : null}
              watchMoveToArcade={store.watchMoveToArcade ? (cb) => store.watchMoveToArcade(cb) : null}
              account={(data) => store.account(data)}
              loans={{ on: loans.cfg.on, set: (on) => switchLoans(loans.cfg, on, api.loan) }}
              loanSettings={<LoanSettings cfg={loans.cfg} call={api.loan} />}
              launch4={async (withReset) => {
                // The server does both at once (functions/coinSeason.js), and only once.
                const r = await store
                  .coinSeason({ action: 'launch', confirm: RESET_WORD, reset: withReset }, actor)
                  .catch((e) => ({ note: { title: `I couldn’t tell if 4.0 launched: ${e?.message || 'no answer'}.`, body: 'Give it a minute. If this still says 4.0 is only on for you, press Launch 4.0 again; it can’t start twice.' } }));
                if (r?.ok) return { ok: true };
                const why = [r?.note?.title, r?.note?.body].filter(Boolean).join(' ');
                return { error: why || '4.0 didn’t launch. Try again.' };
              }}
              film={film.box}
              season={coinSeason}
              coinTools={
                <CoinTools
                  cfg={coinCfg}
                  draft={coinDraft}
                  setDraft={setCoinDraft}
                  // Only what was changed; the season is never in it (only the server writes that).
                  onSave={(coins) => api.saveCoinSettings(coins)}
                  roster={roster}
                  balances={coinToolsOpen ? Object.fromEntries(roster.map((n) => [n, walletOf(n).balance])) : {}}
                  known={ledgerAll}
                  ledger={ledger}
                  onGrant={(g) => api.addCoins({ type: 'grant', by: actor.name, ...g })}
                  onUndo={api.undoCoins}
                  onOpen={() => setCoinToolsOpen(true)}
                />
              }
              seasonTools={store.coinSeason ? <CoinSeasonAdmin season={coinSeason} seasons={seasons} call={(req) => store.coinSeason(req, actor)} /> : null}
              me={actor.name}
              onClose={() => {
                setControlsPage(false);
                goBack('controls');
              }}
            />
          )}
          {shutdownPage && isOwner && (
            <ShutdownPage
              shutdown={shutdown}
              replies={shutdownReplies}
              me={actor.name}
              start={shutdownPage}
              roster={roster.filter((n) => n !== actor.name)}
              onSave={(data) => store.setShutdown(data, actor)}
              onDelete={(id) => store.deleteShutdownReply(id)}
              onReply={(person, text) => store.sendShutdownReply(text, shutdown?.at || 0, actor, person)}
              onClose={() => setShutdownPage(false)}
            />
          )}
          <GameHost api={api} actor={actor} roster={roster} isOn={controls.isOn} />
          {commandsPage && (
            <CommandsPage
              cfg={settings.commands}
              channels={convs.channels}
              bank={bank}
              nameOf={(id, b) => (b?.name ? rename(b.name) : roster.find((n) => personId(n) === id))}
              lottery={lottery}
              onSave={(commands) => api.saveSettings({ commands })}
              onClose={() => setCommandsPage(false)}
            />
          )}
          {adsPage && (
            <AdsSettings
              initial={settings.ads}
              latest={latestAds}
              roster={roster}
              stats={adStats}
              submissions={adSubs}
              onReview={api.reviewAd}
              onDeleteSubmission={api.deleteAdSubmission}
              preview={ads.preview}
              onPreview={ads.setPreview}
              onShowFull={(ad) => ads.value.showFull(ad)}
              onResetStats={() => store.resetAdStats()}
              onSave={(cfg) => api.saveAdSettings(cfg)}
              ledger={ledger}
              competitionDate={competitionDate}
              peopleStats={adPeople}
              onTry={ads.value.tryIt}
              onUploadImage={api.uploadAdImage}
              onClose={() => setAdsPage(false)}
            />
          )}
          {wrapped.node}
          {/* Never both: only one page can hold the taps (cover.js). */}
          {film.node || newYear}
          {phone && (
            <>
              {!chatConvFull && <BottomNav
                snow={winter.on && winter.deco.drifts ? { winter: winter.look === 'winter', dark: darkNow || (view === 'arcade' && arcadeOn), still: !winter.deco.snowAll } : null}
                live={myShift ? { shifts: true } : undefined}
                views={phoneTabs}
                view={phoneTab}
                setView={(v) => {
                  setPhoneSheet(null);
                  // 4.0: Chat is always the list. Tapping it again there stays put.
                  if (four && v === 'chat') setChatHome(true);
                  openPhoneTab(v);
                }}
                badges={{ chat: unreadTotal, arcade: arcadeCount, lablog: labCount }}
                moreOn={phoneSheet === 'more'}
                onMore={() => setPhoneSheet(phoneSheet === 'more' ? null : 'more')}
              />}
              {phoneSheet === 'more' && (
                <MoreSheet
                  views={phoneTabs}
                  hide={four && taskTabHere ? ['milestones'] : []}
                  view={phoneTab}
                  setView={openPhoneTab}
                  four={four}
                  badges={{ chat: unreadTotal, arcade: arcadeCount, lablog: labCount }}
                  live={myShift ? { shifts: true } : undefined}
                  extra={wrapped.on ? [{ id: 'wrapped', label: 'Season Wrapped', icon: 'gift', onOpen: wrapped.show }] : []}
                  onClose={closeSheet}
                  onEditTabs={() => {
                    closeSheet();
                    setEditTabs(true);
                  }}
                />
              )}
              {phoneSheet === 'listFilters' && (
                <Sheet title="Filter" onClose={closeSheet}>
                  <div className="sheet-filters">{listFilterControls}</div>
                  <button className="btn primary big-btn" onClick={closeSheet}>
                    Show tasks
                  </button>
                </Sheet>
              )}
              {phoneSheet === 'filters' && (
                <Sheet title="Filters" onClose={closeSheet}>
                  <div className="sheet-filters">{filterControls}</div>
                  <button className="btn primary big-btn" onClick={closeSheet}>
                    Show tasks
                  </button>
                </Sheet>
              )}
              {phoneSheet === 'me' && (
                <Sheet title="You" onClose={closeSheet}>
                  {meBody(closeSheet, true)}
                </Sheet>
              )}
            </>
          )}
        </div>
      </AdsProvider>
      </WinterContext.Provider>
    </Contexts>
  );
}

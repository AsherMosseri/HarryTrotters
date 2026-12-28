// Small pictures of what's new, for the welcome sheet (TourWelcome.jsx):
// little drawings of the real thing, made with the app's own colors so they
// follow light and dark (no image files to download). One per tour stop id;
// a stop without one here just doesn't get a picture.

import { Icon } from '../components/shell/icons.jsx';

// The app's own icons, never emoji: Help shows these pictures too.
const Pics = ({ names }) => (
  <span className="tw-p-pics">
    {names.map((n) => (
      <i key={n}>
        <Icon name={n} size={22} />
      </i>
    ))}
  </span>
);
const Circle = ({ on = false }) => <i className={`tw-p-circle${on ? ' on' : ''}`} />;
const Bar = ({ w }) => (
  <i className="tw-p-bar">
    <i style={{ width: `${w}%` }} />
  </i>
);

const PREVIEWS = {
  today: () => (
    <>
      <div className="tw-p-band">
        <b>12</b>
        <span>days to League Meet 2</span>
      </div>
      <div className="tw-p-card">
        <span>Going to the lab today?</span>
        <i className="tw-p-btn">Yes, lunch</i>
      </div>
    </>
  ),
  'lab-log': () => (
    <>
      <small className="tw-p-muted">Lunch shift done · 45 min</small>
      <b className="tw-p-title">Log what you did</b>
      <div className="tw-p-row">
        <i className="tw-p-btn">Log it</i>
        <i className="tw-p-btn ghost">Same as Fri</i>
      </div>
    </>
  ),
  'checkin-today': () => (
    <div className="tw-p-card tall">
      <span>
        <b>Going to the lab today?</b>
        <small className="tw-p-muted">You usually go at lunch</small>
      </span>
      <i className="tw-p-btn">Yes, lunch</i>
    </div>
  ),
  'task-circle': () => (
    <>
      <div className="tw-p-task done">
        <Circle on />
        <s>Mount the shooter</s>
        <em>Undo</em>
      </div>
      <div className="tw-p-task">
        <Circle />
        <span>Fix intake jam</span>
        <em className="late">Yesterday</em>
      </div>
      <div className="tw-p-task">
        <Circle />
        <span>Portfolio pages</span>
        <em>Fri</em>
      </div>
    </>
  ),
  'tasks-mine': () => (
    <>
      <small className="tw-p-head late">Overdue</small>
      <div className="tw-p-task">
        <Circle />
        <span>Fix intake jam</span>
      </div>
      <small className="tw-p-head">This week</small>
      <div className="tw-p-task">
        <Circle />
        <span>Charge the batteries</span>
      </div>
    </>
  ),
  'quick-add': () => (
    <>
      <div className="tw-p-input">
        Fix intake <b>@Leonard</b> <b>fri</b>
        <i className="tw-p-btn">Add</i>
      </div>
      <div className="tw-p-row">
        <i className="tw-p-chip">Fix intake</i>
        <i className="tw-p-chip">Leonard</i>
        <i className="tw-p-chip">Fri</i>
      </div>
    </>
  ),
  goals: () => (
    <>
      {[
        ['Finish 2 tasks', 60, '+15'],
        ['2 hours at the lab', 30, '+20'],
        ['A task and 30 min', 10, '+15'],
      ].map(([t, w, c]) => (
        <div key={t} className="tw-p-goal">
          <Circle />
          <span>
            {t}
            <Bar w={w} />
          </span>
          <em>{c}</em>
        </div>
      ))}
    </>
  ),
  coins: () => (
    <div className="tw-p-center">
      <span className="tw-p-coin">
        <i>J</i> 240
      </span>
      <small className="tw-p-muted">Always at the top</small>
    </div>
  ),
  pets: () => (
    <div className="tw-p-center">
      <Pics names={['paw']} />
      <small className="tw-p-muted">Food is always for sale</small>
    </div>
  ),
  candy: () => (
    <div className="tw-p-center">
      <Pics names={['gift']} />
      <small className="tw-p-muted">Real candy for coins</small>
    </div>
  ),
  'board-games': () => (
    <div className="tw-p-board" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => {
        const r = Math.floor(i / 6);
        const dark = (r + i) % 2 === 1;
        const piece = dark && (r === 0 ? 'a' : r === 3 ? 'b' : '');
        return <i key={i} className={`${dark ? 'd' : ''}${piece ? ` p${piece}` : ''}`} />;
      })}
    </div>
  ),
  'chat-list': () => (
    <>
      <div className="tw-p-task">
        <i className="tw-p-dot on" />
        <span># build</span>
        <em>2 new</em>
      </div>
      <div className="tw-p-task">
        <i className="tw-p-dot on" />
        <span>Leonard</span>
        <em>1 new</em>
      </div>
      <div className="tw-p-task">
        <i className="tw-p-dot" />
        <span># general</span>
      </div>
    </>
  ),
  arcade: () => (
    <div className="tw-p-center">
      <Pics names={['arcade', 'blocks', 'trophy']} />
      <small className="tw-p-muted">All the games, one page</small>
    </div>
  ),
  'lablog-page': () => (
    <>
      <small className="tw-p-head">Today at the lab</small>
      <div className="tw-p-line">
        <b>Leonard</b> · Wired the arm
      </div>
      <div className="tw-p-line">
        <b>Grace</b> · New intake
      </div>
      <div className="tw-p-row">
        <i className="tw-p-chip">
          <Icon name="smilePlus" size={14} /> React
        </i>
        <i className="tw-p-chip">
          <Icon name="chat" size={14} /> 2
        </i>
      </div>
    </>
  ),
  'auto-shifts': () => (
    <div className="tw-p-center">
      <b className="tw-p-clock small">0:45</b>
      <small className="tw-p-muted">Starts and ends by itself</small>
    </div>
  ),
  'match-timer': () => (
    <div className="tw-p-center">
      <b className="tw-p-clock">2:30</b>
      <small className="tw-p-muted">TeleOp</small>
    </div>
  ),
  judging: () => (
    <div className="tw-p-center">
      <b className="tw-p-clock small">1:30</b>
      <span className="tw-p-stars">★★★★☆</span>
    </div>
  ),
  jackpot: () => (
    <div className="tw-p-center">
      <Pics names={['ticket']} />
      <small className="tw-p-muted">At 6 PM one ticket wins</small>
    </div>
  ),
};

export const hasPreview = (id) => Object.prototype.hasOwnProperty.call(PREVIEWS, id);

export function TourPreview({ id }) {
  const Draw = PREVIEWS[id];
  if (!Draw) return null;
  return (
    <span className={`tw-pic tw-pic-${id}`} aria-hidden="true">
      <Draw />
    </span>
  );
}

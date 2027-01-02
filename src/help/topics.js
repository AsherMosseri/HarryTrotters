// 4.0's Help: one short topic per thing, a line or two each, with a small
// picture. No React here, so the test (scripts/test-help.mjs) runs it in node.
// Before 4.0, Help is still the older one (components/Help.jsx).
//
// Each: { id, group, icon, title, text, words, pic, page?, on?, loans? }
// - words: what a teammate might type that isn't in the title or the text
// - pic: a tour picture's id (tour/TourPreviews.jsx), where to tap in order (up
//   to 4 chips, each a label or [icon, label]), { row } for chips that aren't
//   steps, or { icon, small: line } ({ odds: 58, small } draws a red and blue
//   win bar). The app's own icons only: no emoji in Help (Asher)
// - page: hidden with that page; on: hidden with that switch (controls.js);
//   loans: hidden while loans are off; tour: hidden when there's no tour
// The owner's own tools never go here, for anyone.
import { REQUESTS_TO } from '../config.js';

const OWNER = REQUESTS_TO.split(' ')[0];
const ME = ['person', 'Your menu'];

// 'manage' is only for team management.
export const GROUPS = [
  ['start', 'Start here', 'flag'],
  ['tasks', 'Tasks and checklists', 'tasks'],
  ['chat', 'Chat', 'chat'],
  ['shifts', 'Shifts and the lab log', 'shifts'],
  ['coins', 'Coins and the Arcade', 'arcade'],
  ['pets', 'Pets', 'paw'],
  ['robot', 'Robot, parts and learning', 'robot'],
  ['comp', 'Competitions and scouting', 'trophy'],
  ['you', 'You and your account', 'person'],
  ['manage', 'Team management', 'shield'],
];

const BY_GROUP = {
  start: [
    { id: 'around', icon: 'board', title: 'Find your way around', text: 'On a phone, the tabs are at the bottom and More has the rest. On an iPad or computer, every page is in the sidebar.', words: 'menu navigate page where tab sidebar', pic: { row: [['today', 'Today'], ['tasks', 'Tasks'], ['chat', 'Chat'], ['more', 'More']] } },
    { id: 'today', icon: 'today', title: 'Today', text: 'What needs you now is at the top, one tap each. The boxes under it open your goals, your pet, the team’s hours and more.', words: 'home first page', pic: 'today' },
    { id: 'tour', icon: 'flag', title: 'Take the tour', text: 'It’s at the top of Help. Do the whole thing, or pick one part.', words: 'tutorial walkthrough show around intro start over again tips', tour: true, pic: ['Help', ['play', 'Take the tour']] },
    { id: 'install', icon: 'touch', title: 'Put the app on your phone', text: 'On an iPhone or iPad, open the site in Safari, tap Share, then Add to Home Screen. Notifications need this.', words: 'install download iphone ipad icon app', pic: [['share', 'Share'], ['plus', 'Add to Home Screen']] },
    { id: 'notify-on', icon: 'bell', title: 'Turn on notifications', text: 'Tap the bell, then Turn on, and allow them. Do it once on each device. Still nothing? Check the app is allowed in your phone’s Settings.', words: 'alerts push ping buzz not getting notification', pic: [['bell', 'The bell'], 'Turn on', 'Allow'] },
    { id: 'notify-pick', icon: 'bellOff', title: 'Choose what pings you', text: 'Me → Notifications has switches for shifts and Kudos, and every chat: tap one to change it. The … in a chat does the same.', words: 'too many notifications stop quiet mentions', pic: [ME, ['bell', 'Notifications']] },
    { id: 'offline', icon: 'cloudOff', title: 'No internet?', text: 'Keep going. What you change is saved on your device and sent when you’re back online. A few things, like coins, need internet.', words: 'offline wifi wi-fi connection signal', pic: { icon: 'repeat', small: 'Saved, sent later' } },
    { id: 'update', icon: 'repeat', title: 'Get the newest version', text: 'The app asks you to tap Update now when there’s one. You can also check at the bottom of Help.', words: 'update app refresh reload upgrade', pic: ['Update now'] },
    { id: 'address', icon: 'copy', title: 'Which address am I on?', text: 'It’s at the bottom of Help, under the version. Tap it to copy it. Handy if you have more than one icon for the app.', words: 'url link website site web address icon which app', pic: [['copy', 'Tap to copy']] },
    { id: 'feedback', icon: 'bulb', title: 'Report a bug or share an idea', text: `Open Feedback in your menu and pick Bug, Idea or Change something. It goes straight to ${OWNER}.`, words: 'request feature broken problem suggestion suggest not working', on: 'requests', pic: [ME, 'Feedback'] },
  ],
  tasks: [
    { id: 'tasks-mine', icon: 'tasks', title: 'Your tasks', text: 'Tasks opens on Mine, soonest due first. Team shows everyone’s, by person.', words: 'my list todo to do assigned overdue', page: 'tasks', pic: 'tasks-mine' },
    { id: 'quick-add', icon: 'plus', title: 'Add a task', text: 'Type it in one line, like “Fix intake @Leonard fri”, and tap Add. No name means it’s yours. The More options button opens the full form.', words: 'new task create make assign give quick due date', page: 'tasks', pic: 'quick-add' },
    { id: 'task-done', icon: 'check', title: 'Finish a task', text: 'Tap its circle, or swipe it right on a phone. Undo shows for a few seconds.', words: 'done complete check off', page: 'tasks', pic: 'task-circle' },
    { id: 'task-edit', icon: 'edit', title: 'Change a task', text: 'Tap it to open it: who, due date, subteam, steps, photos, links and comments. Every change saves by itself.', words: 'edit move deadline reassign comment priority', page: 'tasks', pic: ['Tap a task', 'Change it', 'Saved'] },
    { id: 'task-stuck', icon: 'stuck', title: 'Stuck on a task?', text: 'Set it to Blocked and say why, so someone can help.', words: 'blocked help waiting status', page: 'tasks', pic: ['Open the task', 'Status', 'Blocked'] },
    { id: 'board', icon: 'board', title: 'The board', text: 'Board, at the top of Tasks, has a column for each status. Press and hold a card, then drag it.', words: 'columns kanban drag status table', page: 'tasks', pic: ['To Do', 'In Progress', 'Done'] },
    { id: 'task-from', icon: 'copy', title: 'Turn a message into a task', text: 'Press and hold a chat message, then Task. A Stuck line in the lab log and a scouting note can become one too.', words: 'make a task from chat', page: 'tasks', on: 'makeTask', pic: ['Hold a message', ['tasks', 'Task']] },
    { id: 'undo', icon: 'history', title: 'Get back a deleted task', text: 'Tap Undo right after. Later, open Filter on Tasks, then Recently deleted. It keeps tasks for 30 days.', words: 'undo restore trash mistake recover missing', page: 'tasks', pic: [['filter', 'Filter'], 'Recently deleted'] },
    { id: 'milestones', icon: 'milestones', title: 'Milestones', text: 'The big steps before the next competition. Pick one in a task, and its bar fills in as those tasks get done.', words: 'timeline schedule plan deadline progress', page: 'milestones', pic: { icon: 'flag', small: '3 of 5 done' } },
    { id: 'checklists', icon: 'checklists', title: 'Checklists', text: 'Shared lists for inspection, the pit and competition day. Tap an item to check it off; everyone sees it.', words: 'inspection packing list tick', page: 'checklists', pic: { icon: 'check', small: 'Everyone shares the boxes' } },
    { id: 'checklist-more', icon: 'expand', title: 'Run a checklist full screen', text: 'Tap a list’s play button. Its ⋯ pins it to your Today, copies it, or resets it on its own.', words: 'big rows pin history duplicate uncheck', page: 'checklists', pic: ['A list', ['play', 'Run']] },
    { id: 'rules', icon: 'flag', title: 'How we use tasks', text: 'Every task has an owner and a due date. Change its status as you work, and log every practice run.', words: 'rules expectations', page: 'tasks', pic: { row: ['Owner', 'Due date', 'Status'] } },
  ],
  chat: [
    { id: 'chat-list', icon: 'chat', title: 'Your chats', text: 'Every channel and message in one list. Mentions and unread come first. Chats with nothing new for a month are under Older.', words: 'channels unread red number badge messages older quiet missing', page: 'chat', pic: 'chat-list' },
    { id: 'reply', icon: 'reply', title: 'Reply or react', text: 'Swipe a message right to reply. Press and hold it (right-click on a computer) to react.', words: 'swipe reaction emoji answer', page: 'chat', pic: ['Swipe right', ['reply', 'Reply']] },
    { id: 'chat-more', icon: 'more', title: 'Edit, pin or delete a message', text: 'Press and hold it, then More. You can edit and delete your own.', words: 'delete message unsend remove fix typo copy pinned', page: 'chat', pic: ['Hold a message', 'More…'] },
    { id: 'mention', icon: 'at', title: 'Mention someone', text: 'Type @ and a name, or a subteam like @Programming. Type # to link a task.', words: 'tag ping subteam everyone at', page: 'chat', on: 'mentions', pic: { row: ['@Grace', '@Programming', '#task'] } },
    { id: 'dm', icon: 'person', title: 'Message one person', text: 'Tap New at the top of Chat, or Message on someone’s profile. Add more people for a group.', words: 'dm direct private message text group write someone', page: 'chat', on: 'dms', pic: [['plus', 'New'], ['edit', 'New message']] },
    { id: 'channel', icon: 'hash', title: 'Ask for a channel', text: 'Tap New at the top of Chat, then Ask for a channel. Name it, and pick Everyone or Private. Team management answers.', words: 'new channel create make private group', page: 'chat', on: 'channelRequests', pic: [['plus', 'New'], ['hash', 'Ask for a channel'], 'Send'] },
    { id: 'mute', icon: 'soundOff', title: 'Pin, mute or hide a chat', text: 'Press and hold it in the list, or right-click it. Pinned chats stay on top. Only you see the change.', words: 'pin top silence quiet notifications stop', page: 'chat', pic: ['Hold a chat', 'Mute'] },
    { id: 'send', icon: 'camera', title: 'Send a photo, file or GIF', text: 'Tap ＋ by the message box. Files can be up to 25 MB.', words: 'picture video attach upload image sticker', page: 'chat', pic: [['plus', 'Add'], ['camera', 'Photo'], ['clip', 'File']] },
    { id: 'poll', icon: 'poll', title: 'Make a poll', text: 'Tap ＋ by the message box, then Poll. People can pick choices, pick teammates, or write an answer.', words: 'vote survey question', page: 'chat', on: 'polls', pic: [['plus', 'Add'], ['poll', 'Poll']] },
    { id: 'format', icon: 'edit', title: 'Bold, headings and spoilers', text: 'Tap ＋, then Text formatting. Or type it: **bold**, *italic*, ~~strike~~, ||spoiler||.', words: 'text style markdown underline', page: 'chat', on: 'formatting', pic: { row: ['**bold**', '||spoiler||'] } },
    { id: 'chat-search', icon: 'search', title: 'Find an old message', text: 'Search is above your list of chats. The magnifying glass inside a chat searches just that one.', words: 'search history look up', page: 'chat', on: 'search', pic: [['search', 'Search']] },
    { id: 'commands', icon: 'code', title: 'Type / for commands', text: 'Trotbot answers. Try /mytasks, /remind 2h charge batteries, or /8ball. /help lists them all.', words: 'bot trotbot slash remind reminder', page: 'chat', pic: { row: ['/mytasks', '/remind', '/help'] } },
    { id: 'kudos', icon: 'heart', title: 'Give Kudos', text: 'Tap a teammate, then Kudos, and write one line about what they did. It stays on their profile.', words: 'thank thanks compliment praise nice', pic: { icon: 'heart', small: 'Just thanks, no coins' } },
  ],
  shifts: [
    { id: 'shift-start', icon: 'shifts', title: 'Clock in and out', text: 'On Shifts, tap Start shift when you get to the lab and End when you leave.', words: 'check in sign in timer clock clok begin stop hours', page: 'shifts', pic: [['shifts', 'Shifts'], 'Start shift', 'End'] },
    { id: 'auto-shifts', icon: 'timer', title: 'Shifts that start by themselves', text: 'Say Yes on the lab check-in, and your shift starts and ends on its own. Stay later adds 10 or 20 minutes.', words: 'automatic auto leave early', page: 'shifts', on: 'checkins', pic: 'auto-shifts' },
    { id: 'checkin', icon: 'check', title: 'The lab check-in', text: 'It asks if you’re going to the lab. Your usual answer is one button on Today, and Change fixes it later.', words: 'going today lunch after school yes no', page: 'shifts', on: 'checkins', pic: 'checkin-today' },
    { id: 'location', icon: 'pin', title: 'Why it asks for your location', text: 'To tell you’re at the lab when a shift starts, while the app is open. It keeps how far away you were, never where you are.', words: 'gps privacy track tracking location off', page: 'shifts', pic: [['pin', 'Allow location'], 'At the lab'] },
    { id: 'fix-shift', icon: 'edit', title: 'Fix or add a shift', text: 'On Shifts, open Hours. Under Log, shorten or delete one of yours. A longer or missed one goes to team management first.', words: 'forgot clock in missed wrong time hours change', page: 'shifts', pic: [['shifts', 'Shifts'], 'Hours', 'Add a missed shift'] },
    { id: 'shift-plan', icon: 'target', title: 'Say when you’re coming', text: 'Up next, on Shifts, lists the planned days. Tap I’m in or Can’t.', words: 'schedule attendance rsvp plan absent', page: 'shifts', pic: { row: ['I’m in', 'Can’t'] } },
    { id: 'streaks', icon: 'flame', title: 'Hours and streaks', text: 'Hours, on Shifts, has everyone’s time. A streak is school days or weeks in a row, and weekends and breaks never break it. From June 2027, exam weeks don’t either.', words: 'leaderboard exams finals total time', page: 'shifts', pic: { icon: 'flame', small: 'Breaks don’t break it' } },
    { id: 'lab-log', icon: 'lablog', title: 'Log what you did', text: 'After a shift, Today shows it. Tap what you worked on and how it went. Same as last time does it in one tap.', words: 'lab log write notes notebook quick visit', page: 'lablog', pic: 'lab-log' },
    { id: 'lablog-page', icon: 'lablog', title: 'See what everyone did', text: 'Lab log has everyone’s logs, day by day. React or comment, look at Photos, or see what’s stuck under Blockers.', words: 'feed notebook export photos', page: 'lablog', pic: 'lablog-page' },
  ],
  coins: [
    { id: 'coins', icon: 'coin', title: 'Your coins', text: 'The gold pill at the top. Tap it for where they came from, sending, and the leaderboard.', words: 'jackson balance money history', on: 'coins', pic: 'coins' },
    { id: 'earn', icon: 'plus', title: 'Earn coins', text: 'Finish tasks people give you, spend time at the lab, and hit your goals. The daily question and bingo pay too.', words: 'get make more money how free work', on: 'coins', pic: { row: [['tasks', 'Tasks'], ['shifts', 'Lab time'], ['target', 'Goals']] } },
    { id: 'goals', icon: 'target', title: 'Goals', text: 'Three small ones a day and two for the week, on Today. Each pays once, as soon as you do it.', words: 'daily weekly', on: ['coins', 'goals'], pic: 'goals' },
    { id: 'give', icon: 'share', title: 'Send or ask for coins', text: 'Tap your coins, then Send coins. In the Arcade’s Lounge you can also type /give @Grace 10 or /request @Grace 10.', words: 'give pay gift transfer someone friend', on: 'coins', pic: [['coin', 'Your coins'], 'Send coins'] },
    { id: 'market', icon: 'market', title: 'Spend coins', text: 'The Market has perks, pet things and chat extras. Perks wait for team management’s OK; a no gives your coins back.', words: 'market buy shop store perk refund', page: 'market', on: 'coins', pic: [['market', 'Market'], 'Pick', 'Buy'] },
    { id: 'candy', icon: 'gift', title: 'Candy shop', text: `Real candy, in the Market. Buy it, get it from ${OWNER} at the lab, then tap I got it.`, words: 'gum chocolate snack food', page: 'market', on: 'coins', pic: 'candy' },
    { id: 'arcade', icon: 'arcade', title: 'The Arcade', text: 'Every game in one place. The tiles at the top are your daily bonus, Work, Beg and Rob, and the Lounge is its chat.', words: 'games play lounge daily bonus', page: 'arcade', on: 'coins', pic: 'arcade' },
    { id: 'casino', icon: 'ticket', title: 'Casino games', text: 'Tap one, pick your bet, and tap Start. If a result looks wrong, tap the flag on it.', words: 'slots blackjack crash mines roulette dice coin flip bet gamble lottery highlow report', page: 'arcade', on: 'coins', pic: { icon: 'ticket', small: 'Pick a bet, tap Start' } },
    { id: 'game-limit', icon: 'power', title: 'Why did a game pay nothing?', text: 'Game prizes have a limit each day. The Arcade shows how much of today’s is left. You can still play for fun.', words: 'no coins limit cap max 20', page: 'arcade', on: 'coins', pic: { row: [['coin', 'Left today: 8 of 20']] } },
    { id: 'jackpot', icon: 'ticket', title: 'Daily jackpot', text: 'Buy a few tickets a day in the Arcade. At 6 PM one ticket wins the whole pot.', words: 'lottery raffle', page: 'arcade', on: ['coins', 'jackpot'], pic: 'jackpot' },
    { id: 'board-games', icon: 'game', title: 'Board games', text: 'Chess, Checkers, Parts Empire and more. Play Trotbot, or challenge a teammate, with a bet if you both want.', words: 'reversi mancala backgammon connect 4 tic tac toe dots boxes challenge empire', page: 'arcade', pic: 'board-games' },
    { id: 'tournaments', icon: 'trophy', title: 'Tournaments', text: 'Sign up on the card in the Arcade. You get a notice when your match is ready.', words: 'bracket cup', page: 'arcade', pic: { icon: 'trophy', small: 'Win to move on' } },
    { id: 'loans', icon: 'bank', title: 'Loans', text: 'Tap your coins, then Loans, to ask the bank or a teammate. What’s left on the due date is taken from your coins.', words: 'borrow owe debt interest pay back below zero locked negative', on: 'coins', loans: true, pic: [['coin', 'Your coins'], ['bank', 'Loans']] },
  ],
  pets: [
    { id: 'pets', icon: 'paw', title: 'Get and feed a pet', text: 'Adopt one in the Market, under Pets. Snacks, meals and toys keep its food and fun up.', words: 'adopt animal hungry dog cat pig goat', page: 'market', on: 'coins', pic: 'pets' },
    { id: 'pet-xp', icon: 'progress', title: 'Level up your pet', text: 'Lab time, pet games and feeding give it XP. New levels unlock titles, gear and colors.', words: 'xp level grow gear style dress hat', page: 'market', on: 'coins', pic: { icon: 'sparkle', small: 'Lab time counts most' } },
    { id: 'pet-die', icon: 'heart', title: 'Can my pet die?', text: 'Only after a whole week with no food and no fun. You get a warning on days 3, 5 and 6, and any care starts the week over.', words: 'died dead death starve', page: 'market', on: 'coins', pic: { icon: 'food', small: 'One snack starts it over' } },
    { id: 'pet-city', icon: 'pin', title: 'Pet City', text: 'A little town with everyone’s pets. Tap where you want to walk, and go in any door.', words: 'town walk map', page: 'market', on: 'coins', pic: { icon: 'route', small: 'Tap to walk' } },
    { id: 'pet-games', icon: 'game', title: 'Pet games', text: 'Rhythm games, Stack, Defense and more, from Easy to Nightmare. They give your pet XP, not coins.', words: 'jam beat run pads drums hop rally catch putt song', page: 'market', on: 'coins', pic: { icon: 'sound', small: 'XP, not coins' } },
    { id: 'pet-battle', icon: 'shield', title: 'Battle a pet', text: 'Tap a teammate’s pet in Pet City or on their profile, then Battle. Your pet never gets hurt.', words: 'fight', on: 'petBattles', pic: ['Tap a pet', 'Battle'] },
    { id: 'pet-more', icon: 'plus', title: 'Get another pet', text: 'Once every pet you have is level 5, you can adopt one more. At level 10 a pet can have a baby.', words: 'second two baby give teammate', page: 'market', on: 'coins', pic: { icon: 'paw', small: 'Level 5, then another' } },
    { id: 'pet-photo', icon: 'camera', title: 'Show your real pet', text: 'Tap Add a photo of your real pet, under your pet. The app cuts it out, and team management approves it.', words: 'picture sticker', page: 'market', on: 'coins', pic: [['camera', 'Photo'], 'Cut out', 'Send'] },
  ],
  robot: [
    { id: 'parts', icon: 'parts', title: 'Parts', text: 'Follow each part from Needed to Ordered to Arrived, and link it to the task that’s waiting.', words: 'order buy vendor cost spent shipping', page: 'parts', pic: ['Needed', 'Ordered', 'Arrived'] },
    { id: 'wishlist', icon: 'wishlist', title: 'Wishlist', text: 'Add anything you’d like for the robot or the team: paste its link and the name fills in. Tap +1 on wishes you want too.', words: 'want tool request buy', page: 'wishlist', pic: { row: [['plus', 'Add a wish'], '+1'] } },
    { id: 'robot', icon: 'robot', title: 'The 3D robot', text: 'One finger turns it, two zoom and move it. Tap a piece to take it out, or slide Pull apart. What’s new shows what changed between two versions.', words: 'cad model onshape 3d view compare versions upload pieces explode hide', page: 'robot', pic: { row: ['Turn', 'Zoom', 'Tap a piece'] } },
    { id: 'robot-move', icon: 'move', title: 'Move parts around', text: 'Try an idea on the 3D robot: tap a part, then drag its arrows or use the buttons. Save it for the team. The real robot never changes.', words: 'sandbox layout idea rotate turn 3d robot cad try', page: 'robot', pic: [['robot', 'Robot'], ['move', 'Move parts around']] },
    { id: 'robot-suggest', icon: 'edit', title: 'Suggest a change to the robot', text: 'Tap a piece, then Suggest a change. Write it, draw on the picture, or both. Anyone can set it to Doing or Done.', words: 'pin pins note comment drawing cad fix feedback', page: 'robot', pic: [['robot', 'Robot'], 'Tap a piece', ['edit', 'Suggest a change']] },
    { id: 'resources', icon: 'resources', title: 'Links and files', text: 'Resources has the team’s links for CAD, code and docs. Anyone can add one.', words: 'resources website document manual', page: 'resources', pic: [['resources', 'Resources'], ['link', 'Add link']] },
    { id: 'electrical', icon: 'chip', title: 'What plugs in where', text: 'Open the Electrical diagram in Resources. Port list says what’s in each port; tap a row to see its wire.', words: 'wiring wire hub motor port electrical', page: 'resources', on: 'electrical', pic: [['resources', 'Resources'], ['power', 'Electrical']] },
    { id: 'learn', icon: 'learn', title: 'Learn the robot and the game', text: 'Learn has short games: name that part, rules, wiring, gear ratios and more. Every answer explains itself.', words: 'quiz practice study rules check strategy', page: 'learn', pic: { icon: 'bulb', small: 'Short games' } },
    { id: 'daily', icon: 'news', title: 'The daily question', text: 'It’s in #general at 7 AM on school days. Answer on the card; the first right answers get the most coins.', words: 'trivia morning quiz', page: 'learn', pic: { icon: 'clock', small: '7 AM on school days' } },
    { id: 'tetris', icon: 'blocks', title: 'Tetris and Minesweeper', text: 'Both are in Learn. Play alone, race a teammate, or take on Trotbot at five levels.', words: 'fun game race', page: 'learn', pic: { icon: 'blocks', small: 'Alone or a race' } },
    { id: 'runs', icon: 'runs', title: 'Log a practice run', text: 'In the Match log, add Auto, TeleOp and Endgame points and what went wrong. The chart shows if we’re getting better.', words: 'match log score driver practice chart', page: 'runs', pic: [['runs', 'Match log'], ['plus', 'Log a run']] },
    { id: 'timer', icon: 'timer', title: 'Match timer', text: 'A full-screen match clock with sounds, in the Match log. When time’s up, log the run right there.', words: 'clock countdown practice', page: 'runs', pic: 'match-timer' },
  ],
  comp: [
    { id: 'comp-day', icon: 'trophy', title: 'Competition day', text: 'Today becomes the pit screen: our next match, who’s in it, and a countdown. Tap a match for the teams.', words: 'pit screen queue meet event match schedule', page: 'today', pic: { icon: 'timer', small: 'Next: Q14 in 12 min' } },
    { id: 'predict', icon: 'signal', title: 'Win chances', text: 'The red and blue bar on a match is each side’s chance to win, from past scores. How to read this explains the numbers.', words: 'prediction opr odds ftcscout stats', page: 'today', pic: { odds: 58, small: '58% to 42%' } },
    { id: 'guess', icon: 'target', title: 'Guess the score', text: 'Before a run or match, guess our total in the Match log. The closest guess wins coins.', words: 'predict bet', page: 'runs', on: 'coins', pic: { icon: 'target', small: 'Closest wins' } },
    { id: 'scout-match', icon: 'scout', title: 'Scout a match', text: 'Tap the robot you want to watch, then tap once for everything it scores. Nobody is assigned one. It saves even with bad Wi-Fi.', words: 'scouting watch robot notes form count pollen nectar hive', page: 'scout', pic: ['Auto', 'TeleOp', 'Match over'] },
    { id: 'scout-star', icon: 'wishlist', title: 'Rate a robot with the star', text: 'After a match, pull each point of the star out from the middle, 1 to 5. Skip any you didn’t see.', words: 'rating ratings scouting stars score reliability driving defense', page: 'scout', pic: ['Match over', 'Add more', 'The star'] },
    { id: 'scout-pit', icon: 'camera', title: 'Pit scouting', text: 'In Scout, type a team’s number or name, or take a picture of their sign. Then photos and five quick questions.', words: 'interview team drivetrain sign camera scan spelling same as last meet', page: 'scout', pic: [['scout', 'Scout'], 'Pit scouting', ['camera', 'Sign']] },
    { id: 'scout-team', icon: 'info', title: 'Look up a team', text: 'Tap a team in Scout for its points, autos, photos and notes. Compare puts two or three side by side.', words: 'compare rank ranking alliance opponent partner stats', page: 'scout', pic: [['search', 'Number or name'], 'Compare'] },
    { id: 'judging', icon: 'judging', title: 'Practice for judges', text: 'Judging has the questions they ask and who answers each. Start the clock, then rate every answer 1 to 5.', words: 'interview presentation award portfolio questions', page: 'judging', pic: 'judging' },
    { id: 'outreach', icon: 'outreach', title: 'Log outreach', text: 'After a demo or a visit, tap Log an event. Add who went, how long, and how many people you reached.', words: 'volunteer hours community event demo school portfolio', page: 'outreach', pic: [['outreach', 'Outreach'], ['plus', 'Log an event']] },
  ],
  you: [
    { id: 'profile', icon: 'person', title: 'Change your picture or name', text: 'Edit profile has your picture, colors, name effects, status and a display name.', words: 'pfp avatar photo profile banner pronouns nickname nameplate', pic: [ME, 'Edit profile'] },
    { id: 'look', icon: 'sparkle', title: 'Colors, dark mode and winter looks', text: 'Appearance has light and dark, color themes, and the winter looks. Snow and motion turn off there too.', words: 'theme black background christmas hanukkah kwanzaa new year snow animations calm custom', pic: [ME, 'Appearance'] },
    { id: 'tabs', icon: 'order', title: 'Pick your tabs', text: 'On a phone, Edit tabs in your menu. Drag a tab by its dots; the marked ones are the bar at the bottom.', words: 'reorder move bottom bar customize', pic: [ME, 'Edit tabs'] },
    { id: 'password', icon: 'lock', title: 'Change your password', text: `Change password is in your menu. Forgot it? Ask ${OWNER} to reset it.`, words: 'forgot login log in sign in cant', pic: [ME, 'Change password'] },
    { id: 'app-hours', icon: 'clock', title: 'Your hours in the app', text: 'The app counts how long you’re using it, for your own Season Wrapped at the end of the season. Nobody else can see it in the app.', words: 'screen time tracking how long privacy wrapped', pic: { icon: 'clock', small: 'Only you see it' } },
    { id: 'switch', icon: 'swap', title: 'Use someone else’s device', text: 'Switch user in your menu signs you out, so the next person can sign in. Do it when you’re done.', words: 'logout shared ipad account', pic: [ME, 'Switch user'] },
    { id: 'roster', icon: 'team', title: 'Who’s on the team', text: 'The Roster has everyone, with a dot for each subteam. Tap a person for their role, tasks and profile, or Subteams to see who’s on each.', words: 'members people org chart contact leader captain', page: 'team', pic: [['team', 'Roster'], 'Tap a person'] },
    { id: 'orders', icon: 'ship', title: 'Orders & bookings', text: 'Things you ordered from the ads around the app, with tracking. The ads are just for fun.', words: 'ads ad advertisement remove hide', on: 'ads', pic: [ME, 'Orders & bookings'] },
  ],
  manage: [
    { id: 'm-join', icon: 'team', title: 'Let someone new in', text: 'They wait at the top of the Roster, under Waiting to join. Tap Approve or Turn away.', words: 'approve member new join accept', page: 'team', pic: [['team', 'Roster'], 'Approve'] },
    { id: 'm-roster', icon: 'edit', title: 'Roles, grades and removing people', text: 'Tap a person in the Roster, then Edit. Removing someone signs them out everywhere; what they did stays.', words: 'subteam responsibilities kick delete person', page: 'team', pic: [['team', 'Roster'], 'Edit'] },
    { id: 'm-inactive', icon: 'pause', title: 'Inactive members', text: 'After 3 weeks with no lab time, someone moves to Inactive and isn’t asked or counted. Clocking in brings them back.', words: 'keep active leaderboard absent', page: 'team', pic: [['team', 'Roster'], 'Inactive'] },
    { id: 'm-announce', icon: 'announce', title: 'Post an announcement', text: 'Write in #announcements and everyone gets a notification. A poll there can make everyone answer.', words: 'everyone notify required poll news', page: 'chat', pic: [['announce', '#announcements'], 'Send'] },
    { id: 'm-checkin', icon: 'check', title: 'Set up the lab check-in', text: 'On Shifts, tap Manage, then Lab check-in. Repeat asks by itself. New day asks each person when they first open the app, with no notification.', words: 'ask lunch after school repeat times schedule skip day midnight stop', page: 'shifts', on: 'checkins', pic: ['Manage', 'Lab check-in', 'Repeat'] },
    { id: 'm-location', icon: 'pin', title: 'Set the lab’s location', text: 'Stand in the lab and tap Set the lab’s location here, on Shifts. Test my location shows how far off you are.', words: 'gps radius distance map', page: 'shifts', pic: [['pin', 'Set it here'], 'Test'] },
    { id: 'm-shifts', icon: 'shifts', title: 'Fix anyone’s shift', text: 'On Shifts, Manage clocks people in and plans shifts. Under Hours, tap Edit on any shift. Requests wait on the first tab.', words: 'add missed approve hours csv export season goal', page: 'shifts', pic: [['shifts', 'Shifts'], 'Hours', 'Edit'] },
    { id: 'm-lablog', icon: 'lablog', title: 'Missing lab logs', text: 'The Team tab in Lab log lists shifts with no log. Nudge sends one reminder. The weekly summary is there too.', words: 'nudge remind week report', page: 'lablog', pic: [['lablog', 'Lab log'], 'Team', 'Nudge'] },
    { id: 'm-channels', icon: 'hash', title: 'Add or change a channel', text: 'Tap New at the top of Chat, then New channel. A number there means someone asked for one: approve, edit or decline it.', words: 'rename delete topic color request private', page: 'chat', pic: [['plus', 'New'], ['hash', 'New channel'], 'Approve'] },
    { id: 'm-chat', icon: 'shield', title: 'Look after the chat', text: 'You can delete any message, remove reactions, and add team emoji and stickers. You can read every DM, but not post.', words: 'moderate dms remove emoji sticker', page: 'chat', pic: ['Hold a message', 'Delete'] },
    { id: 'm-comps', icon: 'trophy', title: 'Add a competition', text: 'Tap the countdown on Today, then Add from FTC Events to bring in every event we’re registered for.', words: 'event meet date tournament code', page: 'today', pic: ['The countdown', 'Add from FTC Events'] },
    { id: 'm-compmode', icon: 'play', title: 'Turn on competition mode', text: 'It comes on by itself on competition days. Before that, the button on Today opens the page for only you: pick the event and the drive team there. Turn on for a day shows it to everyone.', words: 'pit drive coach match schedule pull', page: 'today', pic: [['trophy', 'Competition mode'], 'Event', 'Drive team'] },
    { id: 'm-late', icon: 'clock', title: 'Matches running late', text: 'On the pit screen, tap Running behind and say which match is on the field. Every countdown moves for everyone.', words: 'delay behind schedule', page: 'today', pic: ['Running behind', 'Which match'] },
    { id: 'm-picks', icon: 'order', title: 'Make the pick list', text: 'In Scout, drag teams into order, or tap Suggest order. At the table shows the next one in big type.', words: 'alliance selection draft', page: 'scout', pic: [['scout', 'Scout'], 'Pick list'] },
    { id: 'm-milestones', icon: 'milestones', title: 'Milestones and the Monday plan', text: 'Milestones suggests one before each competition. On Mondays, a card on Today turns each line you type into a task.', words: 'week plan suggest delete', page: 'milestones', pic: ['Monday', 'One line each', 'Tasks'] },
    { id: 'm-market', icon: 'market', title: 'Perks, candy and tournaments', text: 'In the Market, approve purchases, mark candy handed over, and start or cancel tournaments. Canceling refunds everyone.', words: 'approve decline purchase owed prize', page: 'market', on: 'coins', pic: [['market', 'Market'], 'Approve'] },
    { id: 'm-coins', icon: 'coin', title: 'See everyone’s coins', text: 'Me → Everyone’s coins. Tap a person for their whole history.', words: 'balance check history leaderboard', on: 'coins', pic: [ME, 'Everyone’s coins'] },
    { id: 'm-judging', icon: 'judging', title: 'Judging questions', text: 'Under Questions in Judging, add or change them, pick who answers each, and add short answer notes.', words: 'interview length edit reorder notes answers', page: 'judging', pic: [['judging', 'Judging'], 'Questions'] },
    { id: 'm-recap', icon: 'news', title: 'The weekly recap', text: 'Trotbot posts it in #general on Sundays at 6 PM. On Today you can preview it, post it early, or skip a week.', words: 'summary sunday report', page: 'today', pic: { row: ['Preview', 'Post', 'Skip'] } },
  ],
};

export const TOPICS = GROUPS.flatMap(([group]) => BY_GROUP[group].map((t) => ({ ...t, group })));

const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);

// The ones this person can use. pages: the pages they can open ('tasks' for
// the board too); isOn: controls.js switches; manager: on team management.
export const topicsFor = ({ pages, isOn, manager = false, loansOn = true, labLogOn = true, tour = true }) =>
  TOPICS.filter(
    (t) =>
      (t.group !== 'manage' || manager) &&
      (!t.page || pages.includes(t.page)) &&
      (t.page !== 'lablog' || labLogOn) &&
      (!t.loans || loansOn) &&
      (!t.tour || tour) &&
      list(t.on).every((id) => isOn(id)),
  );

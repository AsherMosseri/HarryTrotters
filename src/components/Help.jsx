import { useEffect, useState } from 'react';
import { REQUESTS_TO, TEAM_NAME } from '../config.js';
import { useControls } from '../controls.js';
import { getHas4, topVersion, visibleLog } from '../versionGate.js';
import { CHANGELOG } from '../changelog.js';
import { CloseIcon, Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { checkForUpdate } from './UpdateGate.jsx';
import { FlowCard } from './FirstOpen.jsx';
import { isTouch, useEscape } from '../util.js';

const QUICK_TIPS = [
  ['Start on Today', 'The app opens on Today: your tasks, what’s due this week, who’s at the lab, and unread messages.'],
  ['Add a task', 'Tap New task (on Tasks or Today), or + at the top of a column. Give it an owner and a due date.'],
  ['Move it as you work', 'Press and hold a card, then drag it to another column. Or tap the card and change its status.'],
  [
    'Find your way around',
    'On an iPad or computer, every page is in the sidebar on the left, with the chat channels and your messages under them. On a phone, use the tabs at the bottom (More has the rest).',
  ],
  [
    'Turn on notifications',
    'The bell lists announcements, @mentions, tasks given to you, and what’s due tomorrow. Tap the bell, then Turn on, to get them on this device even when the app is closed.',
  ],
  [
    'Have an idea for the app?',
    `Open your menu (your name at the bottom of the sidebar, or your picture on a phone), then Request a feature. It goes straight to ${REQUESTS_TO.split(' ')[0]}.`,
  ],
  ['Deleted something by mistake?', 'Tap Undo, or find it under Filters → Recently deleted for 30 days.'],
];

const RULES = [
  'Every task has an owner and a due date.',
  'Move your card when its status changes.',
  'Stuck? Set it to Blocked and say why.',
  'Log every practice run in the Match Log.',
];

const SECTIONS = [
  [
    'Tasks',
    [
      'Today at a glance: the band at the top counts down to the next competition. Needs you now shows up to 3 things, each one tap: the lab check-in, your lab log after a shift, a task that’s due today or late, and a message that mentions you. Add a task in one line right under them. Under them, boxes show your goals, your pet, the team’s hours and more, and beside them the team robot, who’s at the lab and what got done this week: tap a box to open it.',
      'Mine, Team and Board: Tasks opens on Mine, your open tasks in one list (Overdue, This week, Later, soonest due first; Done this week is folded at the bottom). Team shows everyone’s, by person, with overdue ones flagged. Board is the board as it was. Search and one Filter button (it says when it’s on) are at the top.',
      'Quick add: type a task in one line on Mine or on Today, like “Fix intake jam @Leonard fri”, and tap Add. It shows what it will add (the task, who, the day); tap any of them to fix it. No @name means it’s yours, no day means no due date, and the subteam comes from the person. Days you can type: today, tomorrow, mon to sun, next fri, next week, in 3 days, 12/18, Dec 18. More details opens the full form, filled in.',
      'One tap done: tap the circle on a task to finish it (on a phone you can also swipe it right). Undo shows for a few seconds. It’s the same as moving it to Done.',
      'Make a task where it comes up: “Make this a task?” under a Stuck line in the lab log (or “Something else” when you look for a task that isn’t there), Make this a task under a scouting note, Order it on a wish, and Task, first in a chat message’s menu.',
      'Finished work: Today shows what the team got done this week, with names, and Trotbot posts a short Done today line in #general each evening when something was finished (and a shout-out when a milestone is done).',
      'Tap a card to open it: change who, priority, subteam, due date, and milestone.',
      'Add checklist steps, photos, links, and comments.',
      'Everything you change is saved right away and shown in the task’s Activity.',
      'Filters (My tasks, person, subteam, priority, Hide done) are remembered on this device. If a task seems missing, tap Clear.',
    ],
  ],
  [
    'Milestones',
    [
      'The big steps to get the robot ready, on a timeline to the next competition. Flags mark competition days.',
      'Pick a milestone in a task’s details, and the milestone’s bar fills in as those tasks get done.',
      'Milestones are a tap away from Tasks. The start date is optional (it starts today). Team management: when a competition is coming up with no milestone for it, Milestones suggests one, like Before League Meet 2, ending the day before, with steps to tick that become its tasks. Add it, then Add milestone.',
      'Monday plan (team management): on Monday a card on Today asks what the plan is this week. Each line becomes a task, with the quick-add rules (@name, a day). It stays until Wednesday, or until you plan or tap Not this week.',
      'Status: Not started, On track, At risk (tasks behind schedule), Late (past its end date), Done.',
      'Competitions (next to the countdown at the top here, or tap the countdown on Today): every competition this season, with the dates, place and days to go. Past ones are folded at the bottom.',
    ],
  ],
  [
    'Parts',
    [
      'Track each part as Needed → Ordered → Arrived, with vendor, quantity, and cost.',
      'Link a part to the task waiting on it. The top shows what’s been spent.',
      'The #parts chat sits next to the list, for talking about orders. Open in Chat ↗ has search and pins.',
    ],
  ],
  [
    'Wishlist',
    [
      'A list of things the team would like for the robot (parts, tools, spares, team gear), sorted into categories. Anyone can add a wish: what it is, why, a link and a rough price.',
      'Tap +1 Want this too on a wish you’d like as well, and tap the number to see who else does. Tap it again to take yours back.',
      'Team management approves, orders, or says Not now (with a reason). You get a notification when that happens to a wish you added. Add to Parts puts an approved wish on the Parts list, and when the part arrives the wish shows Got it.',
      'By category or List, filters, sort and search are at the top. Got it and Not now are hidden until you turn them on. Team management can add, rename, recolor, reorder and remove categories (Categories).',
    ],
  ],
  [
    'Checklists',
    [
      'Shared lists for inspection, packing the pit, and competition day. Tick items as you go. Everyone sees the same boxes.',
      'Tap an item to check it off. To change its words, tap ⋯ on the item. Drag the dots on the left to move an item, a heading or a whole list, even onto another list. On a keyboard, the arrow keys move it.',
      '+ Section adds a heading, like Electrical or Mechanical, for items to sit under.',
      'The ⋯ on an item: who’s doing it (they get a notification), a note, a photo as proof, Make it a task (finishing the task checks the item), and Move to another list.',
      'Removed something, unchecked a list or moved an item by mistake? Tap Undo.',
      'The ⋯ on a list: Run it full screen (big rows, the next one lit up, made for the pit), Pin to my Today, History, Duplicate, and Reset on its own (every day at midnight, or before each match like Before queueing). Uncheck all and the resets save what was done in History first.',
      'Mine shows just the items given to you, on every list.',
    ],
  ],
  [
    'Shifts',
    [
      'Clock in with Start shift at the top of the Shifts tab (Started earlier? picks when). While you’re on shift, the Shifts tab has a green dot, and its card shows your time with End; tap the pencil to fix your start time (−15 min, −30 min, −1 h, or pick a time).',
      'Tapped it by mistake? Tap Undo, or in the first 2 minutes End reads Cancel shift: one tap takes the shift back, with no log and no hours.',
      'An auto shift (from the lab check-in) shows when it ends, with Stay later (+10 or +20 min), and Not going after all in its first 15 minutes.',
      'Shifts tab: who’s at the lab now, the schedule (tap I’m in or Can’t), everyone’s hours, and the log of past shifts.',
      'You get a reminder after 4 hours on shift and an hour before a shift you said you’d come to. A shift left running past midnight ends at the last time you used the app (marked auto-ended).',
      'Edit your own past shifts: delete one, or make it shorter, and it saves right away. Making one longer, or adding a shift you forgot to clock, goes to team management to approve first (it shows “waiting for approval” until then). Every change is written down.',
      'Streaks: days in a row with a shift, and weeks in a row. Weekends and breaks never break your streak, and a shift on one still counts. They’re on your profile and the Shifts tab, next to the team’s season numbers.',
      'Lab check-in: when team management asks who’s going to the lab, the app asks you when you open it. Answer Yes or No for lunch and after school; change it later in the Shifts tab.',
      'Lab check-in on Today: if you usually go to the lab on that day, the check-in is one big button on Today, like “Yes, lunch like usual”, and nothing pops up. No lab today and Other times are right below it, and Change fixes it later. The notification asks the same way, and on Android and computers it has Yes and No buttons.',
      'Lab check-in shifts: a Yes starts a shift for you when that lunch or after school starts (the time shows next to Yes), and it ends by itself when that time is over. On the shift button: End now to leave early, Stay later for 10 or 20 more minutes, or Not going after all in the first 15 minutes (that takes the shift back and changes your answer to No). You get a notification when it starts and a few minutes before it ends.',
      'Lab location check: when team management turns it on, the app checks once that you’re at the lab when a shift starts, while the app is open (it asks to use your location). Only how far you were from the lab is kept, never where you are. It never starts or ends a shift and doesn’t change coins or pet XP; team management just sees “Not at the lab” or “Location off” on that shift. If it couldn’t tell, tap Try again.',
      'Shift notifications (bottom of the Shifts tab): turn them off and the start, ending and check-in reminders only go to your inbox, with no notification on your phone.',
      'Required polls work the same way: a poll in #announcements that everyone has to answer pops up until you vote (or write your answer).',
      'Drafts: anything you type and don’t send stays in that channel’s or DM’s box until you come back, and a small pencil next to its name in the channel list shows where one is waiting. Return (Enter) sends; Shift+Return starts a new line.',
    ],
  ],
  [
    'Lab log',
    [
      'Ending a shift asks what you did, mostly with taps: your areas (the only required step), the tasks you worked on and how each went. Finished can move a task to Done, and Stuck can mark it Blocked.',
      'Tasks you touched today are already picked. Add a short line (the chips suggest what the team writes most), a photo, a voice note (hold to talk) and who you worked with. Same as last time fills in your last log.',
      'Under 15 minutes at the lab? Tap Quick visit, nothing to log. Each lab day gets one card in #lab-log with everyone’s logs.',
      'Faster lab log: after a shift, Today shows Log what you did, and the notification when your shift ends opens it too. It’s one screen: the tasks you worked on (tap how it went to switch between Made progress, Finished, Stuck and Just started), what you did, one optional line and who was there. Same as last time saves it in one tap. Missed a few? They’re one short list, with Same as on each.',
      'Lab log page: Lab log (under Team in the sidebar, or More on a phone) has everyone’s logs, newest day first, one card per lab day. Tap a log for its photos and comments. React with 👏 💡 🔥 👀 ✅, or write a short comment (type @ to mention someone). You get a notification when someone comments on your log. Filter by person, area or dates, or search notes and tasks. Blockers lists open Stuck tasks, Photos has every photo, and Export for the notebook makes the notebook pages. The Lab log row in Chat opens it too.',
    ],
  ],
  [
    'Competition',
    [
      'On competition day (every day of a multi-day event) Today becomes the pit screen: our next match, alliance color, partners and a countdown. The rest of the time, Today counts down to the next competition.',
      'Before queueing: a checklist with a big countdown for the drive team. It starts from the match time (or by hand) and resets every match.',
      'After a match, tap in our score on the number pad; it goes straight into the Match Log.',
      'Guess the score: before a practice run or match, guess our total (in the Match Log or on the pit screen). The closest guess wins coins. Whoever logs the run can’t win it.',
    ],
  ],
  [
    'Scout',
    [
      'Scout has every team at the event. Team management pulls the teams and rankings from FTC Events (Pull teams and rankings, then Refresh rankings between matches); anyone can add a team by hand.',
      'Scout a match, by phase: pick the robot from the match’s red and blue teams (or type a number), then Auto, TeleOp and Endgame each get one screen of big Yes / No buttons and + counters. Done shows about how many points it scored; Save, next robot keeps the match and the side. It saves even with bad Wi-Fi and reaches the server when you’re back online. You can fix or delete your own matches on a team’s page.',
      'Map the auto: in Auto, tap Map the auto, tap where the robot started, drag from it to draw where it drove (or tap a spot to drive straight there), and tap Scored here or Parked here. A team’s page shows all its autos on one field, with Replay.',
      'Pit scouting: the Pit tab takes a robot photo (Take photo or Upload), the drivetrain, where it scores, what its auto does, parking and Flowers. Same as last meet copies the last pit scout from another event. Still need scouting on Teams lists the teams here without a pit scout or a photo.',
      'A team’s page starts with about how many points it scores a match and where they come from, then ratings, every match with who scouted it, its autos, pit scouting, photos and a team notes box for everyone. Compare puts two or three teams side by side, with the best in each row in green.',
      'Partner scouting: another team’s scouting site can send us the scouting its owner chooses to share. It shows with a badge naming the site, and Ours, Partner and All pick whose scouting counts. Anything the partner marked as not used is folded away.',
      'Pick list: team management drags teams into order (or uses the arrows), marks Don’t pick and Picked by others, and Suggest order sorts by our scores. At the table is the list in big type for alliance selection. Scouting pays no coins.',
    ],
  ],
  [
    'Learn',
    [
      'Ten games to learn the robot and the game: Name that part, Rules check, Strategy, Wiring puzzle, Spot the problem, Fix the bug, Gear ratios, the Auto path planner, and quizzes from the team’s own work.',
      'Every answer comes with an explanation (and the rule and page). Something wrong with a question? Tap Report a problem.',
      'The daily question is posted in #general at 7 AM on school days. Answer on the card; the first right answers get the most coins.',
      'Trotbot has five levels in Tetris and Minesweeper, from Beginner (slow and makes lots of mistakes) to Insane (near perfect and very fast). Pick one under Race Trotbot, or type /tetris bot insane or /minesweep bot beginner. Beating it pays 1, 1, 2, 4 or 6 coins by level (Minesweeper adds the board’s win coins), within the daily game limit.',
      'Just for fun: Tetris and Minesweeper, alone, against Trotbot, or racing a teammate. Battleship is in #arcade: /battleship @name, Classic rules (turn by turn) or add hitagain (a hit gets another turn). Tap Play on the card to play it big; anyone can Watch.',
    ],
  ],
  [
    'Market',
    [
      'Your coin balance is the gold pill at the top right of every screen. Tap it for your coins: history, sending, and the leaderboard.',
      'Spend Jackson coins on pet care, real perks, chat extras for a day, and tournament entries. Perks wait for team management to approve them; a decline gives your coins back.',
      'Goals: three small goals every day and two for the week, on Today and in Jackson coins (finish a task someone gave you, time at the lab). Each pays its coins once, as soon as it happens.',
      `Candy shop (Market, Candy): real candy at the lab, each with what’s left in stock. Buy it and it says Waiting for ${REQUESTS_TO.split(' ')[0]} until he hands it over; tap I got it once you have it. If he cancels an order, your coins come back.`,
      'Pets: adopt one if you want. It grows with XP (never with coins), needs food and fun, and shows on your profile and next to your name. Don’t see the animal you want? Tap Request a pet under the adopt screen; it goes in Feedback so others can 👍 it.',
      'Pet XP: your pets level up with XP from three places. Lab time: every full 15 minutes at the lab gives each of your pets 1 XP (up to 10 hours a day), plus 4 XP for each school day you come; this is how pets always grew. Pet games: each finished game gives the pet you played with 1 XP, plus 1 to 6 more for harder difficulties (Easy adds nothing, Nightmare 6, Infinite 3), plus 3 for a new best, up to 15 XP a day. Feeding: each pet item gives the pet you bought it for a little XP (a snack or a toy 2, a treat 3, a full meal or a park trip 4), up to 10 XP a day. You see “+3 XP” at the top after a game or a buy, and a little celebration when a pet reaches a new level. The XP bar on each pet shows how far it is to the next level and where its XP came from. XP never pays or costs coins and doesn’t change food or fun, and the server keeps the count, so it can’t be changed from a phone. A pet given to a teammate starts over with them, XP too.',
      'Levels go up to 100, and each one takes a little more XP than the one before. They unlock things just for show: a title (Rookie up to All-Star), gear to dress your pet in (tap Style), like the Royal crown at level 50 and, for goats, the number 12 jersey at 100, fur tints, and a ring around its badge in chat (bronze at 10 up to red, white and blue at 100). Level path in the Pets shelf lists them all.',
      'More pets: once every pet you have is level 5 or more, you can get another one (Adopt another pet under your pets, a baby, or a pet from a teammate). At level 10 a pet can have one baby (Meet the baby): a new pet that grows from your lab time since it was born (and its own games and food). To give one to a teammate, tap Give to a teammate; they can accept or say no thanks within a week, and a pet that moves starts over at level 1 with its new owner.',
      'Pet City (top of the Pets shelf, and on Today): a little town where everyone’s pets live, and you walk around as your first pet. Tap or hold where you want to go (your pet finds its way around buildings), or use the arrow keys or WASD on an iPad keyboard or a computer. Full screen (or Walk around on Today, or the Pet City row on Today) opens it over the whole screen. Every building with a door opens something: the Arcade (the pet games, if you don’t have the Arcade page), its little Arcade chat door for #arcade, the Food shop to feed your pets (the same items, prices and rules as Pet items in Market, Pets), the Lab for Shifts, and the green house for your own pet’s card (or to adopt one). The buttons under the town (Pet games has its own) go straight in without walking, and the Pet games and Pet items on the Pets shelf work the same as before. When a door takes you to another page, Back to Pet City at the top brings you back to the same spot. Everyone else’s pets stroll around on their own; it isn’t live, and where you walk isn’t saved or shown to anyone. Tap a pet to see its owner, level, title and what it wears (and Battle it). With Moving things off (Appearance, Animations), the other pets stand still.',
      'Extra round pets, only on your screen: when one of your pets is full, the Food shop (and Pet items) has Extra helping, which is free. Each one makes your pet rounder on your screen, with no limit, until it fills the whole screen; buying food for a full pet does it too (that costs coins as usual, and the pet stays chubby for a few days for everyone). Nobody else sees it (they see your pet the usual way), and it doesn’t change food, fun, level or coins. It’s kept on this device only, goes back down by itself over a few days, and Slim down puts it back to normal right away (in the town, on your pet’s card and in the Food shop). A huge pet never gets in the way: taps go through it, and the big view closes with any tap.',
      'Team events: for a few days the whole team’s lab time fills a meter, with tiers along the bar. Hours come from real shifts only (each day counts up to 10 hours, like coins). When a tier is reached, everyone with at least 1 hour of their own lab time in those days gets the reward: limited pet gear (like the Pit crew cap or the Nov 14 medal) that any pet can wear at any level, and a notification. Dress up in it from Style. Team management makes, edits and ends events at the bottom of the Pets shelf. Nothing here costs or pays coins.',
      'Photo of your real pet: in Market, Pets, tap Add a photo of your real pet under any of your pets (each pet has its own photo), or under Your real pet if you don’t have one in the app. Pick a photo and the app cuts your pet out of the background on your own device (the first time it gets a cut-out tool, about 47 MB, and keeps it; Wi-Fi is best). Erase or paint back anything it got wrong, see how it looks, and send it. The original photo never leaves your device. Team management approves it first (you see Waiting for team management, or why it was declined), then it shows as a little sticker beside your pet on your pet card, your profile and in Pet City (tap your pet there to see its name). No pet in the app? It shows on your profile. Want the photo to be your pet? Tick Show the photo as … under your pet, and it stands in for the drawing (on your pet card, profile, Pet City and next to your name in chat) instead of sitting beside it; untick it to bring the drawing back. Your levels, needs and gear keep counting either way. If the cut-out tool can’t run (offline, or an old device), you can crop the picture yourself instead. Up to 3 photos a day for each pet; Change photo and Remove photo are under each pet.',
      'Pets can die: a pet with no food and no fun for a whole week (both at 0) dies. You get a notification on days 3, 5 and 6, and its card counts down. Any snack, meal, toy, trip or treat that lifts food or fun starts the week over. While you’re inactive (on the Roster), or while Jackson coins are off, pets sleep instead: they can’t die, and the week starts fresh when you’re back. When a pet dies, Trotbot posts a card in #general where teammates can Pay respects, and it’s listed under In memory on the Pets shelf. Its owner can adopt again once 3 teammates pay respects, or after 3 days, whichever comes first. Their other pets stay. Rather not risk it? Tap Ask to turn off pet death under your pets (a reason is optional). Asher answers, and if he says yes your pets still get hungry but can’t die.',
      'Pet battles: tap a teammate’s pet in Pet City or on their profile and tap Battle (or type /battle @name in #arcade, with a bet like /battle @name 20). They Accept or Decline in #arcade. Each round you both pick one of your pet’s moves; the moves show when both picked, or after 45 seconds (no pick, one is picked for you). The first pet to run out of health loses; after 12 rounds the one with more health left wins. Every kind of pet has its own four moves: two to start, one at level 10 and one at 25 (they’re on your pet’s card). Higher levels are a little stronger, but anyone can win. A bet is optional, the same for both, and the winner takes both; a draw, a decline or a timeout gives it back. A battle never changes your pet: food, fun and level stay the same. Records are on your pet’s card and the Battles board in Pet games.',
      'Pet games (Pets shelf): play with your own pet. Tap a game at the top to switch: the rhythm games (Jam, Run, Pads and Drums) and the rest (Hop, Rally, Stack, Catch, Putt, Defense and Battles). Pick a difficulty first: Easy, Normal, Hard, Harder, Way harder, Impossible (brutal, but it can be beaten) or Nightmare (way past Impossible: only for the best, and almost nobody will finish it), or Infinite, which has no end and gets harder the further you go. Your choice is remembered on this device. Pet Hop: tap (or Space or Up) to hop through the gaps in the field towers; harder means faster, narrower gaps, and on Harder and up some towers slide up and down, and on Nightmare gusts of wind push your pet up and down. Pet Rally: hold Gas to drive to the flag; Brake slows down and backs up. In the air, Gas tips the car back and Brake tips it forward. Your pet rides in the seat, so land softly: a hard landing, a big bump or a flip can bounce it out, and if it falls out the run ends. Easy has a seat belt; the harder ones have a looser seat, less grip and wider jumps (on Nightmare even a medium bump can bounce your pet out). 20 levels, with seesaws, slides that go up and down, boards that drop, ice, mud, wind and big drops; clear a level to open the next one (clearing it on a harder difficulty opens it on the easier ones too). Infinite Rally is one endless track: your score is how far you get. Pet Stack: tap (or Space) to drop each part on the tower, and your pet rides on top. What hangs over the edge is cut off, so the parts get narrower; a perfect drop keeps the whole width, and a few in a row grow it back a little. Your score is how high you stack; harder means faster parts and a smaller perfect window, on Nightmare the parts speed up and slow down as they slide, and Infinite keeps speeding up. Pet Catch: drag, or hold the arrow buttons (or the arrow keys), to run your pet under falling parts and catch them in its bin. Bolts, gears, wheels and batteries are worth more in that order, a golden gear is worth the most, and a run of catches raises your multiplier. Dodge the wrench (it makes your pet dizzy), oil (slippery for a moment) and sparks (they cost a heart; you have three). A missed part costs nothing on Easy, your multiplier on Normal and Hard, and a heart from Harder up. On Nightmare, watch for fake gold gears: duller, with a crack, and catching one costs a heart. Six waves, or endless waves in Infinite. Pet Putt: mini golf in the lab and at the field. Pull back anywhere on the green to aim and set the power, and let go to putt (or the arrow keys and Space). The dotted guide shows where the ball will roll; it gets shorter on harder difficulties (Nightmare has none), the cup gets smaller and the green faster. 18 holes with ramps, foam, bumpers, carts, spinning intakes and conveyors; sink a hole to open the next (a harder difficulty opens the easier ones too), and fewer strokes is better. Every hole is a par 2, and each has a stroke limit (on Nightmare, par is the limit). Infinite Putt is endless new holes: you start with 4 spare strokes, a hole under par adds to them and over par takes them away, and your score is how many holes you sink. Pet Defense: junk, bugs and rogue parts come along the path to the lab door. Tap a bolted pad to build a tower there with scrap (scrap comes from stopping junk and from each new wave, never from coins): the Bolt Blaster shoots one target fast, the Magnet Coil slows and zaps everything near it, the Spark Arc jumps between junk, and the Gear Lobber lobs gears that splash (it can’t hit flying drones). Tap a tower to upgrade it (twice) or sell it for part of what it cost. Your pet guards too: it nips at junk close by and barks every few seconds to stop it for a moment; tap your pet, then a free pad, to move it. Press Start for the first wave; the next ones come on their own, or press Next wave to send one early for a little scrap (2× speeds things up). Junk that reaches the door costs lives (crates and golems cost more), and the game is lost when they run out. Clear every wave to win: three stars with no lives lost, two with half or more left, one for any win. Four maps (win one to open the next; a harder difficulty opens the easier ones too), each with its own board; harder means tougher, faster and more junk, less scrap and fewer lives (Nightmare has 3). Infinite is waves with no end on the Practice Field, and your score is how many you clear. Each game and difficulty has its own best and team board. Just for fun: no coins, and your pet’s food and fun don’t change; finished games give your first pet a little XP (see Pet XP).',
      'Pet Jam (Pets shelf, Pet games): a rhythm sing-off between your pet and a teammate’s pet or Trotbot. The rival sings a phrase, then it’s your turn: press each note as it reaches its target, on the beat (D F J K or the arrow keys, or tap the lanes). Hold the long ones. Nine songs, all made right in the app, each at seven difficulties: from a slow drive home to two very fast, glitchy breakcore songs. Every note you press is a note your pet sings (and the rival’s notes are what the rival sings), so you hear what you play while the band keeps the beat. In a phrase each note of the tune has its own lane: higher notes to the right, lower to the left, the same note in the same lane, and only a big jump in the tune crosses the whole board. A long run that reaches the edge starts a new stair two lanes back. The same phrase always looks the same, the same bit of tune sung higher or lower makes the same shape, and your answer looks like the rival’s call. Easy has the tune’s main notes, Normal the whole tune with the long notes held, and Hard adds grace notes and short runs that land with the drums. Harder is faster singing, with runs, trills and a few two-note harmonies; Way harder has quick runs and trills all the way through; and Impossible the fastest runs and trills, harmonies on the big hits and tighter timing (brutal, but it can be beaten). Nightmare is way past that: the singers also sing the band’s riff in the gaps, with the tightest timing, the fastest notes and misses that cost the most breath. From Harder up the notes scroll faster and a miss costs more breath. Infinite is one endless song that moves through every style, a new one every time: it starts easy and keeps getting faster and busier until you run out of breath; your score and how long you lasted go on its board. Settings (on the song list or in the pause menu): your keys, scroll speed and direction, note look and colors, sound, a timing check, and Practice mode (slower, and you can’t run out of breath; not in Infinite). Just for fun: no coins, and your pet’s food and fun don’t change (finished songs give your first pet a little XP, see Pet XP). Each song and difficulty, and Infinite, has its own team board.',
      'Beat Run, Beat Pads and Pit Drums (Pet games, with Pet Jam): three more ways to play Pet Jam’s songs, with the same keys, timing check, note speed and Practice mode (in Pet Jam’s settings), seven difficulties up to Nightmare (no Infinite), and a team board for each song and difficulty. Every note is a sound in the song. Beat Run: your pet runs to the music. Jump (J K, the up or right arrow, Space, or tap the right side) over each crate on a sung note, hold the jump to glide over a gap on a long note, and duck (D F, the left or down arrow, or tap the left side) under a drone on a snare hit. Easy has no ducking. Beat Pads: targets pop up with the singing. Tap each one as its ring closes on it (or press any of your keys), and hold along a slide. From Harder up a harmony is two targets at once. Pit Drums: the band’s drums come down to two drums. The kick and low toms are the low drum (D F, or the left side), the snare and high tom the high drum (J K, or the right side), a crash is both at once, and a yellow drumroll is to mash as fast as you can. Each difficulty is harder than the one below; on a slow song the hardest can run out of notes to add, and then it’s harder by how it plays: faster, tighter timing, and misses cost more. Just for fun: no coins, and your pet’s food and fun don’t change (finished songs give your first pet a little XP).',
      'Play your own song (Pet Jam, Beat Run, Beat Pads and Pit Drums, under the song list): choose a song file on your device (an MP3, M4A, WAV and so on) and play it at any difficulty. It stays on your device: nothing is uploaded, and there’s no team board for it. Your bests, and the beat it found, are kept on this device; choose the same file again to pick up where you left off. Charts are made from the song itself, the same every time: notes land where sounds start, the lanes follow the tune, and a part that comes back plays the same way. Check the beat to hear a click on each beat. If it’s off, try ×2 or ÷2, tap along to set the speed, or move the clicks earlier or later. Songs up to 8 minutes (a longer one plays its first 8), and songs with a steady drum beat work best. Songs from Apple Music and other streaming apps are locked to their app, so they can’t be opened here.',
      'Tournaments: pay the entry and play in the app; the best Tetris or Minesweeper score wins the pot. Every score is checked by the server, and runs that look too fast wait for team management.',
    ],
  ],
  [
    'Loans',
    [
      `Loans: borrow Jackson coins from the bank or from a teammate. Open your coins (the gold pill at the top right), then Loans, and tap Ask the bank or Ask a teammate. Say how many coins, the interest and when you’ll pay it back (1, 2 or 4 weeks). ${REQUESTS_TO.split(' ')[0]} answers for the bank; its coins are made up, not his. A teammate lends their own coins.`,
      'Loans: interest is Standard (the bank’s rate, or 10% once from a teammate), Once (100 at 10% means you pay back 110) or Per week (5% a week for every week started until you pay it back; pay early and you pay less). Up to 50%, rounded up to whole coins.',
      'Loans: whoever you asked can accept, decline, or counter with a different amount, interest or length. You can take a counter, decline it, or counter back. Every step is in the loan’s History. You get a notification for each answer.',
      'Loans: pay back any amount any time with Pay, or Pay all. You get a reminder 2 days before it’s due. On the due date, whatever is left is taken from your coins, even if that puts you below zero.',
      `Loans: below zero after a due date, you’re locked until you’re back to 0: no betting, no Market, no sending coins, no lending and no new loans. Coins you earn still count and get you there. The lender (${REQUESTS_TO.split(' ')[0]} for the bank) can forgive the loan or give more time.`,
      'Loans: by default, one bank loan at a time (any amount) and two from teammates. Nobody lends while paying back a loan of their own, and two people can only have one loan between them at a time.',
      'Loans from chat: /loan opens Loans, /loan bank 100 for parts or /loan @Leonard 50 opens the form with that filled in (add 10%, once or weekly, and 1w, 2w or 4w for the terms), and /loan pay opens My loans. Nothing is sent until you check the form and tap Send request.',
    ],
  ],
  [
    'Match Log',
    [
      'After each practice run or match, log Auto, TeleOp, and Endgame points.',
      'Write what went wrong. It can create a fix task for you.',
      'The chart shows whether scores are going up.',
      'Match timer: tap Match timer (here or on the pit screen) for a full-screen match clock: 30 seconds of Auto, 8 seconds to pick up the controllers, then 2 minutes of TeleOp with Endgame in the last 30. Start, Pause and Reset; a different sound plays at each change, and the screen stays on while it runs. When time’s up, Log this run opens Log a run with today’s date and the last run’s drive team.',
    ],
  ],
  [
    'Judging',
    [
      'Judging interview: the Judging tab has the questions judges often ask, and who on the team answers each one. Your questions shows the ones you were picked for.',
      'Judging interview practice: tap Practice the interview, pick who’s there and start the clock (10 minutes with a 5-minute presentation first, unless team management changed it). Questions come up at random, favoring ones the people there answer and ones that need work. After each answer, tap 1 to 5 for how it went and add a note, then save the run.',
      'Judging interview progress: Practice shows the questions never practiced, the weakest answers and every past run. Team management adds, edits, orders and removes questions under Questions and sets the interview length.',
    ],
  ],
  [
    'Outreach',
    [
      'Outreach log: tap Log an event after a demo, a school visit, mentoring another team, a workshop or a sponsor visit. Add who went and how many hours each, how many people you reached, a note, photos and a link. You can edit your own; team management can edit any.',
      'Outreach log totals: the top shows this season’s events, team hours, people reached, hours by person and by kind. Export for the portfolio gives it all as text by month to copy or save.',
    ],
  ],
  [
    'Chat',
    [
      '#announcements is for news from team management; everyone can read it, only they can post. New announcements also show at the top of the board.',
      '#general is for everyone; each subteam has its own channel. A number means unread messages (red means someone @mentioned you, your subteam, or @everyone).',
      'Chats list: Chat opens on a list of every channel and direct message. Mentions and unread come first, then the most recent. #arcade folds into one row that says how many are new, Trotbot’s #lab-log never counts as unread, and channels nobody has posted in for a week sit under Quiet channels. Press and hold a chat (or right-click it) to mute it, fold it into Quiet channels, or hide it; only you see the change. Tap Chat again to go back to the last conversation.',
      'Bubbles: in a conversation your messages are on the right and everyone else’s on the left, grouped by who sent them. Back (with how many are unread elsewhere) returns to your chats, the magnifying glass searches the chat, and … has Pinned messages, Members and Notifications. A poll outside #arcade is one bubble, “Poll: … Vote ›”; tap it for the whole poll. The camera button by the message box takes or picks a photo.',
      'Notifications page: Me → Notifications has this device’s phone notifications, shift notifications, Kudos, and every channel and direct message with All, Mentions or Off, in one list. It’s the same setting as … → Notifications in a chat.',
      'Want your own channel? Tap ＋ next to Channels (on a phone, Channel at the top of Chat), pick a name, say what it’s for, and choose Everyone or Private (only the people you invite). Team management reviews every request and you get a notification when it’s approved or not. You can have 3 waiting at once and send 5 a day. A private channel shows with a lock, and only its people (and team management) can read it.',
      'Type @ to mention someone, @Programming (or any subteam) to ping that subteam, # to link a task, and : for emoji (like :fire:).',
      'Polls: pick Choices (your own options), People (everyone, a subteam, or people you choose, like “Who should drive?”), or a written answer. Under “How many can people pick?” choose Just one, or Several: Up to a number, Exactly a number (a vote only counts once someone picks that many), or any number. With several, tap your picks, then press Vote; Change vote lets you redo it until the poll ends. You can turn off “People can vote for themselves”. The top choice (or top few, for “pick 3”) is highlighted, with ties shown as ties.',
      'Tap Aa (＋ → Text formatting) for text styles: bold, italic, bold italic, underline, strikethrough, big/medium/small headings, small gray text, quotes, lists, code, and ||spoilers|| (hidden until tapped). You can also type them: **bold**, *italic*, ***bold italic***, __underline__, ~~strike~~, # Big, ## Medium, ### Small, -# small text, > quote.',
      'The Arcade: games and coins have their own place (Arcade in the sidebar, or More on a phone). At the top are your coins, how much of today’s game limit is left, and the Daily bonus, Work, Beg and Rob tiles, each with a ring that fills until it’s ready again. Daily bonus opens your streak calendar: tap today’s square to stamp it, and each day ahead shows what it pays. Work shows the job you did and the pay (clock in first; Go to Shifts takes you there), Beg is a robot with a tin cup to tap, and Rob picks who, with the odds said first. Each one shows what the server paid when it answers. Then Waiting on you (invites and your move), Live now (games anyone can join), the jackpot, this week’s casino board, the coin leaderboard, tournaments, and every game on its shelf: Casino, Board games, Party, Solo and Pets. Tap a game to pick who, the bet and its options, then Start; it opens full screen. Recent has results and shares, newest first. The Lounge is #arcade’s talk without the game cards: a tab on a phone, beside the games on an iPad or computer. Share (on a result, an invite, a tournament, a pet game best or your place on the board) posts a card to the Lounge or any channel or DM, with a button that opens it in the Arcade.',
      'Casino and coins: in #arcade, bet Jackson coins on /slots, /blackjack, /crash, /mines, /highlow, /roulette, /dice, /coinflip, or the Friday /lottery (one lottery card is open at a time; more tickets go on it). Also only in #arcade: /daily (5 coins, plus 1 for each day in a row, up to 15), /work (only while you’re clocked in), /beg, /rob, /give, /request for coins, /loan, /balance, /leaderboard. Typed anywhere else (DMs too), they don’t send: Go to #arcade takes the command there, ready to send. The server rolls everything.',
      'Daily jackpot: in #arcade, /jackpot 2 buys two tickets for today’s jackpot (/jackpot on its own shows the pot and your tickets). Tickets cost a few coins and you can buy a few a day; the strip at the top of #arcade shows both, with a Buy button. Every ticket goes into one pot, and at 6 PM the server draws one ticket: whoever it belongs to wins the whole pot, and Trotbot posts it. More tickets, better odds. If you’re the only one in, your coins come back. Tickets bought after 6 PM are for tomorrow’s.',
      'Bet limits: a bet can be up to half your coins (at least 10, never more than 1,000). Free games have no limit. Doubling down in blackjack can’t take a bet past 1,000.',
      'This week’s casino board: casino and arcade wins and losses since Monday. Monday morning Trotbot posts the winner and the top 3 in #arcade. See it in #arcade or on the coin leaderboard (This week).',
      'Amounts can be written 2k, 1.5m or 200,000, in bets, /give, /request and /loan: /slots 1.5k is a 1500 bet. They have to come out to whole coins, and the usual limits still apply.',
      'Challenge a teammate to the same coin flip or dice roll: tap Challenge someone on your /coinflip or /dice result (or type /challenge @name coinflip 20, or dice). Your bet is held right away; they have 10 minutes to Accept or Decline, and you can Cancel. When they accept, the server rolls both and the winner takes both bets (a tie gives them back). Up to 500 coins, one challenge waiting at a time, 10 a day.',
      'Ask for something with /request. /request dark mode for the robot tab sends a feature request (with a card in chat everyone can 👍). /request channel build-log, /request pet axolotl and /request style lightning name effect open those request forms with it filled in, and /request on its own opens a picker. /request @Leonard 25 for pizza asks a teammate for Jackson coins: only they see Pay and Decline, and you can Cancel. Paying moves the coins like /give (they need to have it, and it shows in both coin histories with the reason). A request closes after 24 hours. Ask for any amount, as often as you like, and the same person more than once. /request @Programming 5 for pizza (or @everyone) asks each person in the group for 5: one card shows who paid, each person pays or declines their own, and Cancel closes the rest. A group can be the whole team. Only team management’s @everyone buzzes phones; anyone else’s lands quietly in each inbox.',
      `Something look wrong on a casino result? Tap the flag (Report) on it, say what looks wrong, and only ${REQUESTS_TO.split(' ')[0]} sees it. ${REQUESTS_TO.split(' ')[0]} can refund your bet or keep the result, and you get a notification. Your reports and what happened to them are under Jackson coins, Reports. One report per result; nothing is refunded automatically.`,
      'Games in #arcade: challenge anyone (or @Trotbot) to /rps, /tictactoe, /connect4, /duel, or /chess, with an optional bet (games with Trotbot are just for fun, except /rps). Everyone can jump into /trivia, /hangman, /typerace, and /heist. Game prizes and /daily share one limit: 20 coins a day.',
      'Games in #arcade, chess: /chess @name starts a game (add white or black to pick your side, and a bet if you like: /chess @Leonard black 20), and /chess @Trotbot easy, medium or hard plays the computer, just for fun (no bet). In Pet City, the Arcade’s # door can set one up too. Tap Play on the card to open the board: tap one of your pieces to see where it can go, then tap a square; a pawn that reaches the far side asks which piece it becomes. The board turns around when you play Black, and anyone can Watch. The server checks every move and ends the game on checkmate, stalemate, too few pieces left to checkmate, the same position three times, or 50 moves each with no capture or pawn move. You can offer a draw (the other player accepts or says no thanks; playing on says no) or resign. Each move has 10 minutes; after that the other player can claim the win, and a game left alone for 30 minutes goes to whoever was waiting. A bet works like the other challenges: the winner takes both, and a draw gives them back.',
      'Games in #arcade, board games: tap 🎲 Board games at the top of #arcade (or type /games) to see them all: Chess, Checkers, Reversi, Dots and Boxes, Mancala, Five in a Row, Backgammon, Nine Men’s Morris, Connect 4 and Tic-tac-toe. Play Trotbot at Easy, Medium or Hard (just for fun), or challenge a teammate, with a bet if you like. You can also type the game: /checkers @Leonard 20, /reversi @Trotbot hard. Add first or second, or the color, to pick your side. Tap the board on the card to open it, then tap a piece and where it goes. The server checks every move. Each move has 10 minutes; after that the other player can claim the win. You can resign, offer a draw in Checkers and Nine Men’s Morris, and ask for a rematch. A bet works like chess: the winner takes both, a draw gives them back.',
      'Board game rules in short: Checkers: jumps are a must, keep jumping if you can, reach the far side to become a king; 40 moves each without a jump or a plain piece moving is a draw. Reversi: put a disc down so it traps a line of the other color, which flips; no move means you pass; most discs at the end wins. Dots and Boxes: draw a line; close a box to score it and go again. Mancala: sow seeds to the right, skipping the other store; land in your store to go again, land in an empty pit on your side to take the seeds across; most seeds wins. Five in a Row: five or more in a line wins (going first is a small head start). Backgammon: move all your checkers home and bear them off first; doubles play four times; a single checker can be hit to the bar. Nine Men’s Morris: place nine pieces, then move them; three in a line takes a piece; with three left you can fly anywhere; down to two, or stuck, loses.',
      'Parts Empire: a property game for 2–4 players about our lab. Start one from 🎲 Board games or type /empire @Leonard @Grace (add a bet if you like) or /empire bot hard. Anyone can join until the host starts it, and the host can add Trotbot seats (no bet with Trotbot). Roll, move your pet, buy the spaces you land on, and collect rent when others land on yours. Own a whole group to double its rent and add upgrades. Pass Kickoff for a 200 sponsor check; Disqualified! sends you to Robot Inspection (roll doubles or pay 50). Mentor Tip cards are mostly good, Field Fault cards mostly bad. You can trade spaces and bucks on your turn. Bucks are the game’s own money, not Jackson coins. After 12 rounds (about 15–20 minutes), or when only one is left, the most net worth (bucks plus what your spaces and upgrades cost) wins. Each turn has 10 minutes; after that anyone can play it for you, and two in a row puts you out. Team management can rename the spaces and reword the cards (Board games, ✏️ Parts Empire board).',
      'Tournaments: team management can start one from 🎲 Board games (or /tournament): pick the game, when sign-up closes, a prize to mention and an optional entry fee. Sign up on the pinned card in #arcade. When sign-up closes, everyone gets a random spot in the bracket (some get a bye to round two). Each match is a normal game card in #arcade with no bet, and you get a notice when yours is ready. Win to move on; a draw is played again, and after two draws the higher seed moves on. Entry fees make a pot for the winner (or 70% to 1st and 30% to 2nd). You can leave and get your fee back until it starts. Trotbot doesn’t play.',
      'Team commands, anywhere: /task Fix the intake @Leonard friday, /mytasks (check them off right in chat), /overdue, /shift (clock in or out; /shift who), /match 20 45 15 win #7 (saves to the Match Log), /standup.',
      'Type / for commands (Trotbot answers): /help lists them all. Try /8ball, /roll 2d6, /remind 2h charge batteries, /pet @someone, /whois @someone, or /afk lunch.',
      'Some commands take a group instead of one person: /give @Programming 10 (in #arcade) gives 10 to each person in Programming (you need enough for all of them), /highfive @CAD, /hype @everyone, and /hours, /tasks, /streak or /whois @Mechanical for a row per person. Anyone can use a subteam or @everyone in these. Games, bets and /rob are one person at a time.',
      'The buttons by the message box add a photo, a GIF, a poll (choices, people, or a written answer everyone types; whoever made it, or team management, can end it and reopen it later), any file up to 25 MB (videos play right in the chat), team stickers, and emoji (on a phone these are under ＋). Pasting a picture or file works too. Links show a preview, and YouTube videos play in the chat.',
      'Reacting and replying: press and hold a message (or right-click it, or hover over it with a mouse) for 5 quick reactions, Reply, Task, and More… (more reactions, a super reaction, copy, pin, edit or delete your own, and who reacted). Swipe a message right to reply. A plain tap does nothing, so scrolling never opens anything. With a keyboard or screen reader, each message has an “Actions for this message” button.',
      'Pinned messages: press and hold a message, then More… → Pin, to keep it handy. … at the top of the chat → Pinned messages lists them; tap one to jump to it. Anyone who can post in the channel can pin and unpin.',
      'Resources: the team’s links (＋ Add link for CAD, code, and docs) and good FTC links. The Electrical diagram shows what plugs in where; Electrical and team management can edit it.',
      'Notifications for one chat: tap … at the top of the chat, then Notifications: All messages, Only @mentions (the default), or Nothing. Announcements and DMs default to All. Me → Notifications has every chat’s switch on one page.',
      'Direct messages: tap ＋ next to Messages in the sidebar (Direct messages in Chat on a phone), or Message on someone’s profile, to message one person or a group.',
      'Tap anyone’s name or picture for their profile. Open your menu → Edit profile for a picture (GIFs stay animated), a banner, pronouns, about me, your name’s font, colors, and effect (shimmer, neon, outline, 3D pop, glitch, rainbow), a nameplate behind your name in the members list and DMs, an avatar decoration (animated ones like comets, a flame ring, or electric; or a custom one: any ring, colors, and spin, plus stickers you place, size, rotate, and animate), a profile effect (aurora, warp speed, lightning, matrix, sakura, and more, or a custom one that rains, rises, or floats any emoji, GIF, or picture you pick), profile colors (2 or 3), borders around your profile card and your messages, and a status like “🔧 At the lab”. Tap View full profile for their activity, subteammates, when they joined, and a private note only you can see. Calm chat (in the theme menu) keeps animations in chat still until you hover or tap. A green dot means they have the app open; you’ll see when someone is typing.',
      'Kudos: tap a teammate, then Kudos, and write one line about what they did (up to 140 characters). They get a notification, and it stays on their profile for the team to see. One a day for each teammate, and no coins: it’s just thanks. Whoever gave it can take it back.',
      'Display name: in Edit profile, Profile, type any name you like (up to 30 characters, emoji are fine) and tap Save. Everyone sees it with your real name right after it, like “Captain Gears (Asher Mosseri)”, in chat, #arcade, the Roster, boards, Pet City and Today, so it’s always clear who you are. It can’t be a teammate’s name, and you can change it 3 times a day. Use my real name takes it off. @mentions still use your real name (typing your display name after @ finds you too).',
    ],
  ],
  [
    'Robot (3D)',
    [
      'The CAD team uploads each version from Onshape (Export → GLTF, Coarse or Medium detail).',
      'Spin with one finger, pinch to zoom, two fingers to pan. Tap a part to select it; the eye in the Parts list hides or shows it.',
      'Pins: tap the robot to leave a note on a part, link it to a task or part, and resolve it when fixed.',
      'Sandbox: move or rotate parts to try ideas and save the layout. It never changes the real CAD.',
      'Compare: two versions side by side. Green = added, red = removed, orange = moved.',
    ],
  ],
  ['Team', ['The org chart and everyone’s responsibilities and open tasks.']],
  [
    'Notifications',
    [
      'The bell lists announcements, @mentions, tasks someone gave you, and a 7:30 AM reminder of what’s due tomorrow. Tap one to go there.',
      'Phone notifications: tap the bell, then Turn on, and allow them. Turn them on for each device you use.',
      'On iPad and iPhone the board opens only from the Home Screen app, which is what lets notifications work (iOS 16.4 or later). On a computer, it works in the browser.',
      'Turned them off by mistake? On iPad/iPhone: Settings → Notifications → 32313 Tasks.',
      'Switch user (in your menu) stops sending your notifications to that device.',
    ],
  ],
  [
    'Your account',
    [
      'Sign in with your name and your own password; each device stays signed in. On a new device, type your full name and password (the team code is only for your first password, a new one after a reset, or someone new). Change it from your menu → Change password. Forgot it? Ask Asher to reset it.',
      'Switch user (in your menu) signs this device out so someone else can use it. Signing back in needs your password.',
      'New to the team? After you set up your name, team management lets you in; the app opens by itself as soon as they do.',
      'Appearance (in your menu: your name at the bottom of the sidebar, or your picture on a phone) picks light, dark, or automatic, a color theme, Calm chat, Animations, and Coin numbers (1,234, 1234, or 1.2k) for this device.',
      'Custom… in Appearance makes your own theme: any colors (even moving), a picture, GIF, or emoji pattern behind the app, and floating emoji or GIFs. Surprise me picks for you, and My profile matches your profile.',
      'Winter looks (December 1 to the end of February): Appearance has a Seasonal section with Winter, Christmas, Hanukkah, Kwanzaa and New Year, and how much decoration: Subtle (the colors and a small scene), Medium (a scene on Today, frost and a little snow) or Full (snow on every screen too). Pick your look asks once each winter, and Keep my current look keeps yours. Snow stands still with Animations off or Calm chat. Market, Pets has free winter gear for your pets (yours to keep), Pet City gets snow, and chat has winter reactions when you press and hold a message.',
      'Edit tabs (in your menu on a phone): drag the tabs into your order. It follows you to every device; on a phone, your first four are the tab bar.',
      'Jackson coins: 15 for each task you were given that gets done (when someone else made it; up to 5 tasks a day) and 4 an hour at the lab (1 for every full 15 minutes, added up per day; time before 3.0 earned 5 an hour), up to 10 hours a day. Games, trivia, and /daily pay up to 20 a day together, plus lab bingo, streak milestones, and the daily question. Now and then a little coin hides somewhere in the app: tap it to pick it up (up to 5 a day). Your balance, history, Send, and the leaderboard are in your menu; spend them in the Market. Nobody can hold more than 1,000,000 coins. Amounts can be typed short: 2k is 2,000. If a number ever looks wrong, open Compare with the server at the bottom of History: it shows what the server counts next to what this app shows, and says where they differ.',
      'New friends showing up around the app? Their buttons take bookings, orders, and submissions. Want a spot of your own? Tap “Get your spot here” on one of them. Need a break? Look for the button that clears them away for a while.',
      'Orders & bookings (in your menu): what you ordered or booked from them, with tracking. Each one asks its own questions, and when it’s delivered or it’s time, you get a notification (quietly at night) and something to do: open it, play it, or answer back.',
      'When the site is updated, you’ll be asked to tap Update now.',
    ],
  ],
];

// Owner-only tools (Controls, refunds, the bank, pet death asks) never go in
// Help, for anyone: they live on Asher's own pages.
const MANAGER_TIPS = [
  'Everyone’s coins: in the Coins screen, the Everyone tab lists each person’s balance, earned coins and casino net (search by name). Tap someone for their whole history with the balance after each entry, filters (Earned, Spent, Casino, Gifts, Prizes, Market), a total, and Compare with the server for that person.',
  'Roster: Edit anyone’s role, subteams, responsibilities, and name. Add or remove people. Removing someone signs them out everywhere and deletes their password; their messages, tasks, shifts and coins stay. Someone new (or removed) who signs in waits at the top under Waiting to join until you tap Approve (or Turn away).',
  'Inactive members: anyone with no lab time for 3 weeks is inactive (someone new gets 3 weeks to come first). They fold away under Inactive at the bottom of the Roster, with when they last came, and only team management sees that, there and on their profile. They’re off the coin and hours leaderboards, and lab check-ins and required polls don’t ask them or wait on them. Nothing else changes, and nothing is deleted. On the Roster, Keep active or Edit, Status sets Automatic, Keep active or Inactive. Clocking in makes anyone active again, a manual Inactive too.',
  'Market: see the candy owed (Candy) and mark it handed over, add perks (or pick from the ideas), approve or decline purchases, and start tournaments (the entry takes short amounts like 2.5k). Canceling one refunds every entry, and can delete it from the list too; finished ones can be deleted. In a tournament’s results you can void anyone’s result, and Clear or Void runs that need a check.',
  'Competition mode (on Today): turn it on for an event or scrimmage, pick the event and drive team (two drivers, drive coach, human player and media: they all get the queue alerts), and type in the match schedule or pull it from FTC Events. On a competition day, that competition’s event code is filled in for you: tap Use it.',
      'Running behind: when the field is late, team management taps Running behind on Our matches and says which match is on the field right now. The app works out how far behind that is from the FTC Events schedule (or estimates it from our matches; you can type the scheduled time too), or you can type the hours and minutes yourself. Every match we haven’t played yet moves later for everyone (the countdowns, the schedule and the queue alerts), with the schedule’s time crossed out, and our matches before the one on the field count as done. Update it as the field moves along; Back on time clears it, and it clears itself at the end of the day.',
      'Heading home (on the pit screen): about when we’ll leave, from when the matches end (the event’s last match from FTC Events, or our last one, plus any delay), then finishing the last match, alliance selection, the playoffs if we’re in them, awards, and packing up. Until we know about the playoffs it shows both times. Team management taps Change to set how long each part takes, whether we’re in the playoffs, or when the matches end.',
      'Tap any of our matches on the pit screen to see who’s in it: both alliances, with each team’s place, record and ranking points. Rankings & all matches (under Our matches) lists every team’s place and every match at the event, with scores; search by team number, name, or a match like Q14. Tap a team to see all its matches. Everything comes from FTC Events when team management taps Pull from FTC Events.',
      'Team stats from FTCScout: tap any team (in a match, in Rankings, or on its Scout page) for its season: the share of matches it won, its OPR (about how many points it adds to an alliance) with its world rank, auto and teleop, every event it went to with its place and record, and its past matches with scores and who it played with and against. Stats update when you open a team (if they’re a few hours old) or when you tap Update; team management can get every team at once from Rankings & all matches.',
      'Predictions: every match not played yet shows each alliance’s chance to win (the red and blue bar) and its predicted score, split into auto, teleop and endgame, from the teams’ OPR on FTCScout. Our matches show our chance on Our matches and under the next match; tap it for the details and strategy tips (play it safe, offense or defense, auto, endgame, partners). Played matches show the real score by part next to the prediction. “How to read this” on each screen explains every number, and records say W-L-T (wins, losses, ties) right next to them.',
      'Scores by themselves: in competition mode the app pulls from FTC Events every 3 minutes (schedule, scores and places) and refreshes FTCScout stats every 15 to 30 minutes. Our official score goes into the match log (and the score pad) on its own; anything typed in by hand wins. Team management can turn this off in Competition setup (Update by itself).',
  'Weekly recap: Trotbot posts it in #general on Sundays at 6 PM. Preview it on Today, post it early, or skip a week. Questions people report are listed on Learn for you to check.',
  'Competitions (Milestones, Competitions, or tap the countdown on Today): Add, edit or delete the season’s competitions: name, kind, first and last day, place, FTC event code and a note. Add from FTC Events brings in every event the team is registered for at once, skipping ones already on the list. With nothing coming up, Today and Milestones say Add the next competition.',
  'Milestones: delete milestones.',
  'Delete checklists, and permanently delete tasks from Recently deleted.',
  'Chat: post in #announcements (everyone gets a notification), use @everyone, delete any message, and remove reactions (the crossed-out face on a message).',
  'Channels: ＋ next to Channels adds one; ⋯ on a channel in the sidebar (⚙ in Chat on a phone) renames it, sets its topic and subteam color, moves it up or down, or deletes it.',
  'Channel requests: when a teammate asks for a channel, a line shows on Today and a number shows on the ＋ next to Channels. Open it to Approve with one tap, Edit (rename it or change who’s invited) then approve, or Decline with a short note. Approving makes the channel, adds the invited people to a private one, posts the first message, and tells the person. Private channels you aren’t in are under Team messages (you can read them, not post).',
  'Team emoji: open the emoji picker and tap ＋ under Team emoji to add your own (:name:), or remove them. Stickers: open stickers and tap ＋.',
  'Lab log: ending your shift asks what you did, mostly with taps: the areas you worked in (required), which tasks, how each went (Finished can move it to Done, Stuck can mark it Blocked), then an optional line with suggestion chips, a photo, a voice note (hold to talk, up to 30 seconds) and who you worked with. Done is always at the bottom, and Same as last time fills in your previous log. A visit under 15 minutes just ends with “Quick visit, nothing to log”. It’s required, and #lab-log has one Trotbot card per lab day that fills in as people log. Edit yours from that card. If a shift ends without a log (you forgot to clock out), the app asks the next time you open it.',
  'Lab log page, team management: the Team tab lists shifts in the last two school weeks that have no log. Nudge sends that person one reminder (once a day for each log; on a day off it waits in their inbox without a buzz). The weekly summary skips break weeks with nothing in them, and adds up hours by area, tasks done, open blockers, photos and who logged, with Copy as text and Copy for the notebook. You can remove any comment.',
  'Shifts: Lab check-in asks everyone who’s going to the lab (lunch / after school). Lunch is split by middle and high school lunch using each person’s grade, which you set on the Roster (Edit). Repeat makes it ask by itself every school day (at midnight unless you change it), every weekday, or on the days you pick. Tap upcoming days to skip them, or use Not today / Not tomorrow on the Shifts tab (each with Undo). In #announcements, polls can be set so everyone has to answer.',
  'Shifts: a Yes on the lab check-in starts that person’s shift at the start of that lunch or after school and ends it at the end (plus up to 20 minutes if they stay later). Change the times in the check-in settings (Shift times).',
  'Lab location (Shifts tab): stand in the lab and tap Set the lab’s location here, or paste “lat, lng” from Apple or Google Maps. Then turn on Check location for shifts. Test my location shows how far you are and how sure the phone is. The check counts anyone within the distance you set (75 m to start), so nearby buildings count too. Shifts show “Not at the lab”, “Location unsure”, “Location off” or “Didn’t check in”; nothing shows when they were there. Only the person and team management see these.',
  'Shifts: Clock in… several people at once, End anyone’s shift, Plan a shift (once or weekly), set the season hours goal, add a missed shift, fix or delete any shift, approve or decline people’s requests for longer or missed shifts, see every shift change, and Export CSV.',
  'DMs: you can read every DM (under Team messages in the sidebar, or Team DMs on a phone) but can’t post in other people’s. You can change anyone’s profile picture and custom status from their profile (Edit profile → Status), and clear anyone’s display name (Edit profile → Profile → Clear display name; they’re told).',
];

// 4.0 calls feature requests Feedback (bugs, ideas and changes, with area tags).
const FEEDBACK_TIP = [
  'Found a bug, or have an idea?',
  `Open your menu (your name at the bottom of the sidebar, or your picture on a phone), then Feedback. Pick Bug, Idea or Change something, and up to 3 areas. It goes straight to ${REQUESTS_TO.split(' ')[0]}.`,
];
function TipList({ four = false }) {
  return (
    <ul className="tips">
      {QUICK_TIPS.map((tip) => (four && tip[0] === 'Have an idea for the app?' ? FEEDBACK_TIP : tip)).map(([title, text]) => (
        <li key={title}>
          <div>
            <b>{title}</b>
            <p>{text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Rules() {
  return (
    <div className="rules">
      <h3>How we use the board</h3>
      <ol>
        {RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
    </div>
  );
}

// 4.0's welcome: the four places to know, a line each. The rest is in the
// short tour, the page tips and Help.
const WELCOME_ROWS = [
  ['today', 'today', 'Today', 'What needs you now, all on one page.'],
  ['tasks', 'tasks', 'Tasks', 'Yours come first. Tap the circle when one is done.'],
  ['chat', 'chat', 'Chat', 'Talk to the whole team, your subteam or one person.'],
  ['shifts', 'shifts', 'Shifts', 'Your time at the lab, counted for you.'],
];

// Shown once after joining. In 4.0 it's step 1 of the first-open flow (step:
// "Step 1 of 5") and short; notifications get a step of their own there.
export function WelcomeCard({ name, showRobot, pushStatus, onEnablePush, onClose, step = null }) {
  const controls = useControls();
  const short = !!step || controls.v4 === true;
  useEscape(onClose, !short);
  const [busy, setBusy] = useState(false);
  if (short)
    return (
      <FlowCard step={step} title={`Welcome, ${name.split(' ')[0]}`} sub={`This is where ${TEAM_NAME} plans, builds and talks.`} primary={['Let’s go', onClose]} id="welcome-title">
        <ul className="fo-list fo-places">
          {WELCOME_ROWS.filter(([tab]) => controls.tabOn(tab)).map(([tab, icon, title, line]) => (
            <li key={tab}>
              <Icon name={icon} size={22} />
              <span>
                <b>{title}</b>
                <small>{line}</small>
              </span>
            </li>
          ))}
        </ul>
        <p className="muted small fo-note">Questions later? Help is in your menu.</p>
      </FlowCard>
    );
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog welcome" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="welcome-title">
          <h2 id="welcome-title">Welcome, {name.split(' ')[0]}</h2>
          <p className="muted">Here’s how the {TEAM_NAME} task board works.</p>
          <TipList four={controls.v4 === true} />
          <Rules />
          <p className="muted small">You can see these tips again anytime with Help in your menu.</p>
          {pushStatus === 'off' ? (
            <>
              <button
                className="btn primary big-btn"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await onEnablePush();
                  onClose();
                }}
              >
                {busy ? 'Turning on…' : 'Turn on notifications'}
              </button>
              <button className="link-btn" onClick={onClose}>
                Not now
              </button>
            </>
          ) : (
            <button className="btn primary big-btn" onClick={onClose} autoFocus={!isTouch}>
              Got it
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}

// Asks the site for the newest version now. A newer one opens the update screen.
export function UpdateCheck() {
  const [state, setState] = useState(null); // null | 'checking' | result
  const run = async () => {
    setState('checking');
    setState(await checkForUpdate());
  };
  return (
    <div className="update-check">
      <button className="btn" onClick={run} disabled={state === 'checking'}>
        {state === 'checking' ? 'Checking…' : 'Check for updates'}
      </button>
      <span className="muted small" role="status">
        {state?.status === 'latest' && `You’re on the newest version (${state.release || topVersion(CHANGELOG, getHas4())}).`}
        {state?.status === 'new' && `Version ${state.release} is ready.`}
        {state?.status === 'offline' && 'Couldn’t check. Are you online?'}
      </span>
    </div>
  );
}

// Help about something switched off (Controls) is hidden with it: whole
// sections for tabs, single lines for features.
const SECTION_TABS = {
  Parts: 'parts',
  Wishlist: 'wishlist',
  Checklists: 'checklists',
  Shifts: 'shifts',
  'Match Log': 'runs',
  Scout: 'scout',
  Judging: 'judging',
  Outreach: 'outreach',
  Chat: 'chat',
  'Robot (3D)': 'robot',
};
const LINE_FEATURES = [
  [/^Casino and coins|^Daily jackpot|^Games in #arcade|^Jackson coins|^Spend Jackson coins|^Candy shop|^Goals:|^Pets:|^Tournaments:|^Guess the score|^Market:|^Loans:|^Bank loans:/, 'coins'],
  [/^Lab check-in|Lab check-in asks|a Yes on the lab check-in/, 'checkins'],
  [/^Daily jackpot:/, 'jackpot'],
  [/^Required polls/, 'requiredPolls'],
  [/^Polls:/, 'polls'],
  [/^Tap Aa/, 'formatting'],
  [/^Direct messages|^DMs:/, 'dms'],
  [/^New friends showing up|^Orders & bookings/, 'ads'],
  [/^Custom… in that menu/, 'themes'],
  [/^Winter looks \(December/, 'themes'],
  [/^Team emoji:/, 'teamEmoji'],
];
// 4.0 (3.13–3.15) in Help: only for people who have it (src/controls.js
// useV4). Lines about something that came with it are hidden; lines it
// changed read as they did before (the coin rules from before 4.0: a
// googol, pay that grows with your balance, no candy, no overfeeding).
const V4_LINES = [
  /^The Arcade:/,
  /^Today at a glance:/,
  /^Lab check-in on Today:/,
  /^Faster lab log:/,
  /^Lab log page/,
  /^Lab check-in shifts:/,
  /^Lab location check:/,
  /^Shift notifications \(bottom/,
  /^Goals:/,
  /^Candy shop/,
  /^Bet limits:/,
  /^This week’s casino board/,
  /^Daily jackpot:/,
  /^Games in #arcade, board games:/,
  /^Board game rules in short/,
  /^Parts Empire:/,
  /^Tournaments: team management can start one/,
  /^Shifts: a Yes on the lab check-in starts/,
  /^Lab location \(Shifts tab\)/,
  /^An auto shift \(from the lab check-in\) shows when it ends/,
  /^Match timer:/,
  /^Map the auto:/,
  /^Pit scouting: the Pit tab/,
  /^Partner scouting:/,
  /^Judging interview/,
  /^Outreach log/,
  /^Mine, Team and Board:/,
  /^Quick add:/,
  /^One tap done:/,
  /^Make a task where it comes up:/,
  /^Finished work:/,
  /^Milestones are a tap away from Tasks/,
  /^Monday plan \(team management\)/,
  /^Chats list:/,
  /^Bubbles: in a conversation/,
  /^Notifications page:/,
  /^Kudos:/,
  /^Winter looks \(December/,
];
const BEFORE_V4 = [
  // 4.0 moved your shift from the clock in the top bar to the Shifts tab's card.
  [/^Clock in with Start shift at the top of the Shifts tab/, 'Tap the clock next to the bell to clock in. It shows a timer while you’re on shift; tap it to say what you’re working on, fix your start time (−15 min, −30 min, −1 h, or pick a time), or End shift now.'],
  [/^Tapped it by mistake\? Tap Undo, or in the first 2 minutes/, 'Tapped it by mistake? Tap Undo, or Cancel shift in the first 15 minutes.'],
  [/^Scout a match, by phase:/, 'Scout a match: pick the match and the team, tap 1 to 5 for Auto, TeleOp, Endgame, Reliability and Drive / defense, tap any tags that fit and add one line. Save and next clears the form and keeps the match. It saves even with bad Wi-Fi and reaches the server when you’re back online. You can fix or delete your own notes in a team’s page.'],
  [/^A team’s page starts with about how many points/, 'A team’s page shows our averages, the tags that come up most, every note with who wrote it, and a team notes box for everyone.'],
  [/^Tap Aa \(＋ → Text formatting\)/, 'Tap Aa for text styles: bold, italic, bold italic, underline, strikethrough, big/medium/small headings, small gray text, quotes, lists, code, and ||spoilers|| (hidden until tapped). You can also type them: **bold**, *italic*, ***bold italic***, __underline__, ~~strike~~, # Big, ## Medium, ### Small, -# small text, > quote.'],
  [/^Pinned messages: press and hold/, 'Pins: tap a message, then Pin, to keep it at the top of the channel. Pinned messages show in a bar under the channel name: tap it to jump to the message (tap again for the next one), or See all. Anyone who can post in the channel can pin and unpin.'],
  [/^Reacting and replying:/, 'Tap (or hover over) a message to react (the burst button gives an animated super reaction), reply, pin it, edit or delete your own, or turn it into a task with +Task. Tapping a message also shows who reacted with what. The pin and search buttons at the top of a channel show its pinned messages and search it.'],
  [/^Notifications for one chat:/, 'The bell at the top of a channel: All messages, Only @mentions (the default), or Nothing. Announcements and DMs default to All.'],
  [/^Extra round pets, only on your screen/, 'Extra round pets, only on your screen: when one of your pets is full, the Food shop (and Pet items) has Extra helping, which is free. Each one makes your pet rounder on your screen, with no limit, until it fills the whole screen; feeding a full pet anyway does it too. Nobody else sees it (they see your pet the usual way), and it doesn’t change food, fun, level or coins. It’s kept on this device only, goes back down by itself over a few days, and Slim down puts it back to normal right away (in the town, on your pet’s card and in the Food shop). A huge pet never gets in the way: taps go through it, and the big view closes with any tap.'],
  [/^Jackson coins: 15 for each task/, 'Jackson coins: 15 for each task you were given that gets done (when someone else made it; up to 5 tasks a day) and 4 an hour at the lab (1 for every full 15 minutes, added up per day; time before 3.0 earned 5 an hour), up to 10 hours a day. Games, trivia, and /daily pay up to 20 a day together, plus lab bingo, streak milestones, and the daily question. Pay grows with your balance: each earning (tasks, lab time, /work, prizes, bingo, streaks, hidden coins) pays its normal amount or about 0.01% of your balance (its lowest in the last day), whichever is more. Now and then a little coin hides somewhere in the app: tap it to pick it up (up to 5 a day). Your balance, history, Send, and the leaderboard are in your menu; spend them in the Market. Coins go up to a googol (1 followed by 100 zeros); past about 9 quadrillion the biggest numbers are rounded. Amounts can be typed short: 2k, 5m, 3b, 1t, 5qa, 2qi, 1sx, 1sp, 1oc, 1no, 1dc, and on up every -illion (1ud, 1dd, 1td, 1qad, 1qid, 1sxd, 1spd, 1ocd, 1nod, 1vg, 1uvg, 1dvg, 1tvg, 1qavg, 1qivg, 1sxvg, 1spvg, 1ocvg, 1novg, 1tg, 1utg, 1dtg), or 2.5e40, or googol. If a number ever looks wrong, open Compare with the server at the bottom of History: it shows what the server counts next to what this app shows, and says where they differ.'],
  [/^Pets: adopt one if you want\./, 'Pets: adopt one if you want. It grows with XP (never with coins), needs food and fun, and shows on your profile and next to your name. Don’t see the animal you want? Tap Request a pet under the adopt screen; it goes in the feature requests so others can 👍 it.'],
  [/^Market: see the candy owed/, 'Market: add perks (or pick from the ideas), approve or decline purchases, and start tournaments (the entry takes short amounts like 2.5k). Canceling one refunds every entry, and can delete it from the list too; finished ones can be deleted. In a tournament’s results you can void anyone’s result, and Clear or Void runs that need a check.'],
];
// With 4.0 the games and coins moved from #arcade into the Arcade: those
// lines say where things are now (the old #arcade words are for everyone else).
const inArcade = (line) => line.replace(/ in #arcade\b/g, ' in the Arcade').replace(/^Games in #arcade/, 'Games in the Arcade');
const FOR_V4 = [
  [
    /^Casino and coins: in #arcade/,
    () =>
      'Casino and coins: in the Arcade, tap a casino game (Slots, Blackjack, Crash, Mines, High-low, Roulette, Dice, Coin flip, or the Friday Lottery), pick your bet and tap Start. Typing a game anywhere, like /slots 20 or /chess @name, opens its start sheet in the Arcade, filled in. /daily (5 coins, plus 1 for each day in a row, up to 15), /work (only while you’re clocked in), /beg and /rob are tiles at the top of the Arcade; typed anywhere, they run there too and open their tile’s screen with the result. /give, /request for coins, /loan, /balance and /leaderboard go in the Arcade’s Lounge. The server rolls everything.',
  ],
  [/^Daily jackpot: in #arcade/, (line) => line.replace('in #arcade, /jackpot 2 buys', 'the Jackpot card in the Arcade buys tickets (or type /jackpot 2 for two). /jackpot 2 buys').replace('the strip at the top of #arcade shows both', 'the card shows both')],
  [/^This week’s casino board/, (line) => line.replace('in #arcade. See it in #arcade or', 'in the Lounge. See it in the Arcade or')],
  [/^Games in #arcade: challenge anyone/, (line) => inArcade(line).replace('challenge anyone (or @Trotbot) to', 'tap a game on a shelf, or challenge anyone (or @Trotbot) to') + ' The Arcade shows how much is left today.'],
  [/^Games in #arcade, chess:/, inArcade],
  [/^Games in #arcade, board games:/, (line) => inArcade(line).replace('tap 🎲 Board games at the top of #arcade (or type /games) to see them all', 'the Board games shelf in the Arcade has them all')],
  [/^Tournaments: team management can start one/, (line) => inArcade(line).replace('from 🎲 Board games (or /tournament)', 'from the Tournaments card in the Arcade').replace('Sign up on the pinned card in the Arcade', 'Sign up on the Tournaments card in the Arcade')],
  [
    /^Chats list:/,
    (line) =>
      line
        .replace('#arcade folds into one row that says how many are new', 'the Arcade has its own row, with how many Lounge messages are new and how many games wait on you')
        .replace('Trotbot’s #lab-log never counts as unread', 'the Lab log row opens the Lab log page'),
  ],
  // 4.0's Lab log page takes the place of #lab-log.
  [/^Under 15 minutes at the lab\?/, (line) => line.replace('Each lab day gets one card in #lab-log with everyone’s logs.', 'Each lab day gets one card on the Lab log page with everyone’s logs.')],
  [/^Lab log: ending your shift asks/, (line) => line.replace('#lab-log has one Trotbot card per lab day', 'the Lab log page has one card per lab day')],
  [/^Just for fun: Tetris and Minesweeper/, (line) => line.replace('Battleship is in #arcade', 'Battleship is in the Arcade')],
  [/^Pet battles:/, inArcade],
];
const helpLine = (line, four) =>
  four ? FOR_V4.find(([re]) => re.test(line))?.[1](line) || line : BEFORE_V4.find(([re]) => re.test(line))?.[1] || line;
const helpShows = (line, controls) =>
  LINE_FEATURES.every(([re, id]) => !re.test(line) || controls.isOn(id)) &&
  (controls.v4 || !V4_LINES.some((re) => re.test(line))) &&
  !(controls.labLog === 'off' && /^Lab log page/.test(line));

// tour: { label, run } when a version's tour can be replayed ("Show me what's new").
export function HelpDialog({ isManager, showRobot, onClose, onVersionLog, onRequests, tour = null }) {
  const controls = useControls();
  // The version log as this person sees it (no 4.0 until it's on for them).
  const newest = visibleLog(CHANGELOG, controls.v4 === true)[0];
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog help" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="help-title">
          <div className="panel-head">
            <h2 id="help-title">Help</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <button className="version-chip" onClick={onVersionLog}>
            <span>
              Version <b>{newest?.version}</b> · {newest?.title}
            </span>
            <span className="link-btn">Version log →</span>
          </button>
          {tour && (
            <button className="version-chip tour-chip" onClick={tour.run}>
              <span>
                <b>{tour.label}</b> · a quick tour, right on the screen
              </span>
              <span className="link-btn">Start →</span>
            </button>
          )}
          <UpdateCheck />
          {controls.isOn('requests') && (
            <button className="version-chip idea-chip" onClick={onRequests}>
              <span>
                {controls.v4 ? (
                  <>
                    <b>Feedback</b> · bugs and ideas go straight to {REQUESTS_TO.split(' ')[0]}
                  </>
                ) : (
                  <>
                    <b>Request a feature</b> · ideas go straight to {REQUESTS_TO.split(' ')[0]}
                  </>
                )}
              </span>
              <span className="link-btn">Send →</span>
            </button>
          )}
          <TipList four={controls.v4 === true} />
          <Rules />
          <div className="help-sections">
            {SECTIONS.filter(
              ([title, items]) =>
                (showRobot || title !== 'Robot (3D)') && controls.tabOn(SECTION_TABS[title]) && items.some((t) => helpShows(t, controls)),
            ).map(
              ([title, items]) => (
                <details key={title}>
                  <summary>{title}</summary>
                  <ul>
                    {items
                      .filter((t) => helpShows(t, controls))
                      .map((t) => (
                        <li key={t}>{helpLine(t, controls.v4)}</li>
                      ))}
                  </ul>
                </details>
              ),
            )}
            {isManager && (
              <details open>
                <summary>Team management only</summary>
                <ul>
                  {MANAGER_TIPS.filter((t) => helpShows(t, controls)).map((t) => (
                    <li key={t}>{helpLine(t, controls.v4)}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

# Sending scouting entries to the Harry Trotters app

Thanks for sharing your scouting with us. Your site sends each entry to one
web address, and our app shows it next to our own scouting, marked with your
site's name. We only receive what you send: we never sign in to, call or read
your site. If we turn on reading for your key, your site can also read the
scouting our own team enters: see "Reading our scouting" at the end.

## How to send

- Address: `https://us-central1-ftc-32313-tasks.cloudfunctions.net/scoutFeed`
- Method: `POST`, with the header `Content-Type: application/json`
- Your key goes in the header `Authorization: Bearer YOUR_KEY`. Keep the key on
  your server if you can (it works from a browser too). Anyone with it can
  send entries as your site, so don't post it anywhere public. If it leaks,
  tell us and we'll make you a new one.
- Body: `{ "entries": [ ... ] }`, 1 to 100 entries a call.
- Limits: 60 calls a minute and 5,000 entries a day (UTC) per key.

```js
async function sendToHarryTrotters(entries) {
  const res = await fetch('https://us-central1-ftc-32313-tasks.cloudfunctions.net/scoutFeed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer YOUR_KEY' },
    body: JSON.stringify({ entries }),
  });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error); // says which entry and field
  return out; // { ok: true, saved, updated, removed }
}
```

## Sending again, edits and deletes

- Every entry needs your own `id` for it (text, up to 100 characters). Send
  the same `id` again and we update our copy: nothing is ever doubled. So
  after an edit, just send the whole entry again.
- To remove one, send `{ "id": "match-1842", "deleted": true }`.
- If you mark entries Approved / Not used, send `approved` (true / false) or
  `reviewStatus` ("Approved", "Not used", "Pending"). Not used entries are
  folded away and left out of our averages.

## Answers

- `200` `{ "ok": true, "saved": 3, "updated": 1, "removed": 0 }`
- `400` the body or an entry isn't right; nothing in the call was saved.
  The error says where, like `entries[2].teleopPollen: must be a whole number from 0 to 99`.
- `401` the key is missing, wrong, or turned off.
- `413` more than 100 entries (or a body over 1 MB).
- `429` over a limit; wait `Retry-After` seconds.

## Fields

Every field is optional except `id` and `team`. Unknown fields are ignored.

### On every entry

| Key | Type | What it is |
|---|---|---|
| `id` | text, up to 100 | your entry's id (required) |
| `kind` | one of "match", "pit", "note", "rating", "photo", "auto", "video" | what it is (default "match") |
| `team` (or `teamNumber`) | whole number 1 to 99999 | the team scouted (required) |
| `event` (or `eventCode`) | text, up to 60 | "League Meet 3" or an FTC event code like "USFLFNM3" |
| `matchNumber` (or `match`) | whole number 1 to 999, or text like "Q12" | the match |
| `alliance` | "Red", "Blue" or "Both Sides" | their alliance |
| `scouterName` (or `scouter`) | text, up to 60 | who scouted it, as shown on your site |
| `scouterTeam` | whole number | which team the scout is on |
| `approved` | true / false | your admins' Approved (true) / Not used (false) |
| `reviewStatus` | "Approved", "Not used" or "Pending" | the same, as text |
| `at` (or `updatedAt`, `createdAt`) | milliseconds since 1970, or an ISO date | when it was scouted or last changed |
| `note` (or `notes`, `text`) | text, up to 1000 | the note |
| `deleted` | true | remove our copy |
| `auto`, `teleop`, `endgame`, `total` | number 0 to 1000 | points, if your site works them out |
| `tags` | list of up to 12 texts | short labels |
| `extra` | object, up to 40 fields of short text, number or true/false | anything else worth showing |

### Match (kind "match"): your BIOBUZZ match form

| Key | Type | Label on your form |
|---|---|---|
| `autoLeave` | true / false (or "Yes" / "No") | Left the wall |
| `autoPark` | true / false (or "Yes" / "No") | Parked in auto |
| `autoDidNothing` | true / false (or "Yes" / "No") | Did nothing in auto |
| `doesNectar` | true / false (or "Yes" / "No") | Does Nectar |
| `endgamePark` | true / false (or "Yes" / "No") | Parked at end |
| `autoPollenHive` | whole number 0 to 40 | Pollen into the Hive (auto) |
| `autoHiveTips` | whole number 0 to 10 | Hive tips (auto) |
| `teleopPollen` | whole number 0 to 99 | Pollen scored (TeleOp) |
| `teleopNectar` | whole number 0 to 40 | Nectar scored (TeleOp) |
| `teleopHiveTips` | whole number 0 to 30 | Hive tips (TeleOp) |
| `scoringRating` | one of "Weak", "OK", "Strong" | Scoring |
| `defense` | one of "None", "Some", "Heavy" | Defense |
| `problems` | list of "Broke Down", "Lots Of Fouls" | Problems |
| `brokeDown`, `lotsOfFouls` | true / false | the same, as two answers |

### Pit (kind "pit")

| Key | Type | Label on your form |
|---|---|---|
| `drivetrain` | one of "Mecanum", "Tank", "Swerve", "Other" | Drive |
| `scoresIn` | list of "Hive", "Garden", "Flower" (or one as text) | Scores in |
| `autoCapabilities` | "None", "Leave / Park", "Launches", "Tips Hive": one as text, or a list | Auto |
| `parksAtEnd` | true / false | Parks at end |
| `endgameFlowers` | true / false | Endgame Flowers |
| `extraNotes` | text, up to 500 | Extra notes |

### Team rating (kind "rating")

| Key | Type | Label |
|---|---|---|
| `ratingAuto`, `ratingTeleop`, `ratingReliable` | number 1 to 5 | the Auto, Teleop and Reliable stars |
| `ratingScale` | 5 or 10 | send 10 if your stars go to 10 |
| `ratings` | object with `auto`, `teleop`, `endgame`, `reliability`, `drive`, 1 to 5 | the same rows by our names |

### Robot photo (kind "photo"), video (kind "video")

| Key | Type | What it is |
|---|---|---|
| `photoUrl` or `photos` | an https:// link, or a list of up to 4 | the photo |
| `videoUrl` | an https:// link | the video |
| `part` | "Auto", "TeleOp", "Endgame" or "Other" | What part of the match? |
| `caption` | text, up to 200 | What's in it? |

Links are opened by our teammates' phones, so they need to work without
signing in to your site.

### Auto path (kind "auto")

| Key | Type | What it is |
|---|---|---|
| `alliance` | "Red", "Blue" or "Both Sides" | as on your form |
| `pathMode` | "Tap Key Poses" or "Draw Path" | how it was drawn |
| `poses` or `path` | list of up to 400 points, each [x, y] or { "x": .., "y": .. } | Start first, then each stop (or the drawn line) |
| `name` | text, up to 80 | Name |
| `notes` | text, up to 1000 | Notes |

Points are from 0 to 1 across the field (or inches, 0 to 144): x from the
red alliance wall (left, 0) to the blue one (1), y from the rear wall (0) to
the audience (1), as the field looks from above with red on the left.

### Note (kind "note")

`text` (or `note`): the note, up to 1000 characters.

## A full match entry

```json
{
  "entries": [
    {
      "id": "match-1842",
      "kind": "match",
      "team": 16759,
      "event": "League Meet 3",
      "matchNumber": 14,
      "alliance": "Red",
      "scouterName": "Scout A",
      "scouterTeam": 32313,
      "approved": true,
      "at": "2027-01-16T10:42:00Z",
      "autoLeave": true,
      "autoPark": false,
      "autoPollenHive": 3,
      "autoHiveTips": 0,
      "autoDidNothing": false,
      "teleopPollen": 11,
      "teleopNectar": 2,
      "teleopHiveTips": 1,
      "scoringRating": "OK",
      "doesNectar": true,
      "defense": "Heavy",
      "endgamePark": true,
      "problems": [
        "Lots Of Fouls"
      ],
      "note": "Fast cycles from the near side."
    }
  ]
}
```

## A full pit entry

```json
{
  "entries": [
    {
      "id": "pit-77",
      "kind": "pit",
      "team": 16759,
      "event": "League Meet 3",
      "scouterName": "Scout A",
      "drivetrain": "Mecanum",
      "scoresIn": [
        "Hive",
        "Flower"
      ],
      "autoCapabilities": "Launches",
      "parksAtEnd": true,
      "endgameFlowers": false,
      "extraNotes": "New intake since Meet 2."
    }
  ]
}
```

## Reading our scouting

If we turned on reading for your key, your site can also read the scouting
our own team enters, with the same key. You get only what we chose to share
for your key: our match scouting and ratings, our pit scouting (photos only if
we turned them on) and the auto paths we drew. You never get entries from
other partner sites, our notes, or anything else that stays on our team. Each
entry has the name of the teammate who scouted it, as our app shows it.

- Address: `https://us-central1-ftc-32313-tasks.cloudfunctions.net/scoutExport`
- Method: `GET`, with the header `Authorization: Bearer YOUR_KEY` (the key
  you send with). The same care applies: keep it on your server if you can.
- Limits: 60 calls a minute and 5,000 calls a day (UTC) per key, up to
  100 entries a page.

### Filters and paging

| Query | What it does |
|---|---|
| `event` | the FTC event code, like `USFLFNM3` (required) |
| `updatedSince` | only entries added or changed since then: milliseconds since 1970 or an ISO date. Send the `asOf` of your last read |
| `limit` | entries a page, 1 to 100 (default 50; more than 100 is read as 100) |
| `cursor` | the `next` of the page before. It keeps that read's `event` and `updatedSince`, so send only the cursor (and `limit`) |

Keep asking with `next` until it is `null`. Every page of one read has
the same `asOf` (when the read started): send it as `updatedSince` next
time, and you won't miss anything that changed while you were paging.
`updatedSince` goes by when our server got the change, so an entry a
teammate saved offline still shows up once it reaches us.

### Deletions

The last page (`next` is `null`) also has `ids`: the id of every entry
your key can read for that event right now, whatever `updatedSince` was.
Remove any of our entries you keep for that event whose id isn't in `ids`:
we deleted it, or we stopped sharing that kind of entry with you. That's the
only thing you need to do for deletions.

### Answers

- `200` `{ "ok": true, "event", "asOf", "shared", "entries", "next", "ids" }`
  (`ids` on the last page only; `shared` says what we share with your key:
  `matches`, `pit`, `photos`, `autos`, each true or false)
- `400` a filter or the cursor isn't right; the error says which.
- `401` the key is missing, wrong, or turned off.
- `403` the key can send but not read. Ask us to turn on reading.
- `405` not a `GET`.
- `429` over a limit; wait `Retry-After` seconds.

```js
async function readHarryTrotters(event, updatedSince) {
  const entries = [];
  let cursor = '';
  let page;
  do {
    const query = cursor
      ? `cursor=${encodeURIComponent(cursor)}`
      : `event=${event}${updatedSince ? `&updatedSince=${encodeURIComponent(updatedSince)}` : ''}`;
    const res = await fetch(`https://us-central1-ftc-32313-tasks.cloudfunctions.net/scoutExport?${query}`, {
      headers: { Authorization: 'Bearer YOUR_KEY' },
    });
    page = await res.json();
    if (!page.ok) throw new Error(page.error);
    entries.push(...page.entries);
    cursor = page.next;
  } while (cursor);
  // Save or update each entry by its id, then remove any of ours for this
  // event whose id isn't in page.ids. Keep page.asOf for next time.
  return { entries, ids: page.ids, asOf: page.asOf };
}
```

### Fields we send

The same names and formats as the fields you send us (above), so the same
code can read both. Every entry has:

| Key | Type | What it is |
|---|---|---|
| `id` | text | our id for it, like `match-a8Kq2LmN0pXr` (it never changes) |
| `kind` | "match", "pit" or "auto" | what it is |
| `team` | whole number | the team scouted |
| `event` | text | the FTC event code |
| `matchNumber` | text like "Q14" or "P3" | the match (match and auto entries) |
| `alliance` | "Red" or "Blue" | their alliance, if the scout marked it |
| `scouterName` | text | the teammate who scouted it, by the name our app shows now |
| `scouterTeam` | 32313 | our team |
| `at` | ISO date | when it was scouted |
| `updatedAt` | ISO date | when our server last got a change to it |

Match entries (`kind` "match", if we share matches) add the match form's
answers that the scout filled in, by the same keys as your match form above
(`autoLeave`, `autoPark`, `autoPollenHive`, `autoHiveTips`,
`autoDidNothing`, `teleopPollen`, `teleopNectar`, `teleopHiveTips`,
`scoringRating`, `doesNectar`, `defense`, `endgamePark`, `brokeDown`,
`lotsOfFouls`), and:

| Key | Type | What it is |
|---|---|---|
| `ratings` | object with `auto`, `teleop`, `endgame`, `reliability`, `drive`, whole numbers 1 to 5 | our star ratings (only the rows the scout tapped) |
| `ratingScale` | 5 | our stars go to 5 |
| `tags` | list of "autoScores" (Scores in auto), "fastCycles" (Fast cycles), "goodDefense" (Good defense), "strongEndgame" (Strong endgame), "consistent" (Consistent), "brokeDown" (Broke down), "penalties" (Penalties), "tippy" (Tips over) | quick labels the scout tapped |

Pit entries (`kind` "pit", if we share pit scouting):

| Key | Type | What it is |
|---|---|---|
| `drivetrain` | one of "Mecanum", "Tank", "Swerve", "Other" | Drive |
| `scoresIn` | list of "Hive", "Garden", "Flower" | Scores in |
| `autoCapabilities` | list of "None", "Leave / Park", "Launches", "Tips Hive" | What its auto does |
| `parksAtEnd` | true / false | Parks at end |
| `endgameFlowers` | true / false | Endgame Flowers |
| `photos` | list of up to 4 https:// links | robot photos, only if we share photos |
| `photosExpireAt` | ISO date | when those links stop working (60 minutes after your call) |

Photo links stop working after an hour. Show them, or save a copy of the
photo if you want to keep it; ask again for fresh links. A pit entry with
only notes (or only photos, when we don't share photos) isn't sent.

Auto paths (`kind` "auto", if we share auto paths): one per scouted match
where the scout drew the robot's auto.

| Key | Type | What it is |
|---|---|---|
| `pathMode` | "Draw Path" | how it was drawn |
| `poses` | list of [x, y], numbers 0 to 1 | the start first, then the path |
| `start` | text | the start spot's name on our field map, like "rear" |
| `marks` | list of { "x", "y", "kind" }, kind "score" or "park" | where it scored or parked |

Points are on the robot's own side, the same way you send them: x from the
red alliance wall (0) to the blue one (1), y from the rear wall (0) to the
audience (1), as the field looks from above with red on the left.

### A full answer

```json
{
  "ok": true,
  "event": "USFLFNM3",
  "asOf": "2027-01-16T11:00:00.000Z",
  "shared": {
    "matches": true,
    "pit": true,
    "photos": true,
    "autos": true
  },
  "entries": [
    {
      "id": "auto-a8Kq2LmN0pXr",
      "kind": "auto",
      "team": 16759,
      "event": "USFLFNM3",
      "matchNumber": "Q14",
      "alliance": "Red",
      "scouterName": "Scout A",
      "scouterTeam": 32313,
      "at": "2027-01-16T10:42:00.000Z",
      "updatedAt": "2027-01-16T10:43:10.000Z",
      "pathMode": "Draw Path",
      "poses": [
        [
          0.1667,
          0.0625
        ],
        [
          0.2778,
          0.2083
        ],
        [
          0.25,
          0.4167
        ]
      ],
      "start": "rear",
      "marks": [
        {
          "x": 0.25,
          "y": 0.4167,
          "kind": "score"
        }
      ]
    },
    {
      "id": "match-a8Kq2LmN0pXr",
      "kind": "match",
      "team": 16759,
      "event": "USFLFNM3",
      "matchNumber": "Q14",
      "alliance": "Red",
      "scouterName": "Scout A",
      "scouterTeam": 32313,
      "at": "2027-01-16T10:42:00.000Z",
      "updatedAt": "2027-01-16T10:43:10.000Z",
      "autoPollenHive": 3,
      "autoHiveTips": 0,
      "teleopPollen": 11,
      "teleopNectar": 2,
      "teleopHiveTips": 1,
      "autoLeave": true,
      "autoPark": false,
      "autoDidNothing": false,
      "doesNectar": true,
      "endgamePark": true,
      "brokeDown": false,
      "lotsOfFouls": true,
      "scoringRating": "OK",
      "defense": "Heavy",
      "ratings": {
        "auto": 4,
        "teleop": 5,
        "endgame": 3,
        "reliability": 4,
        "drive": 4
      },
      "ratingScale": 5,
      "tags": [
        "fastCycles"
      ]
    },
    {
      "id": "pit-c3Vb7YtQ1zWe",
      "kind": "pit",
      "team": 16759,
      "event": "USFLFNM3",
      "scouterName": "Scout B",
      "scouterTeam": 32313,
      "at": "2027-01-16T09:15:00.000Z",
      "updatedAt": "2027-01-16T09:15:30.000Z",
      "drivetrain": "Mecanum",
      "scoresIn": [
        "Hive",
        "Flower"
      ],
      "autoCapabilities": [
        "Leave / Park",
        "Launches"
      ],
      "parksAtEnd": true,
      "endgameFlowers": false,
      "photos": [
        "https://storage.googleapis.com/YOUR_BUCKET/scout/k2j4h6/p9x8w7.jpg?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Expires=3600&X-Goog-Signature=..."
      ],
      "photosExpireAt": "2027-01-16T12:00:00.000Z"
    }
  ],
  "next": null,
  "ids": [
    "auto-a8Kq2LmN0pXr",
    "match-a8Kq2LmN0pXr",
    "pit-c3Vb7YtQ1zWe"
  ]
}
```

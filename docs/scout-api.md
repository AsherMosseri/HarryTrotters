# Sending scouting entries to the Harry Trotters app

Thanks for sharing your scouting with us. Your site sends each entry to one
web address, and our app shows it next to our own scouting, marked with your
site's name. We only receive what you send: we never sign in to, call or read
your site.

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

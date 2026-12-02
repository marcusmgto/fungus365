# 🍄 Fungus 365

A mushroom-themed week calendar that connects to your Google Calendar.
The mushroom's 7 white spots are the days of the week. Each one shows what's on that day,
from every calendar you have in Google (personal, work, shared ones, holidays…).

- Click a spot to see the whole day, then add, edit or delete events
- `+ New` (or press **N**) to plant a new event
- `‹ ›` or the arrow keys to move between weeks, **T** to jump to today
- **Calendars** menu: turn calendars on/off, start weeks on Monday, refresh
- On a phone, the spots show a count and a day-by-day list appears under the mushroom

It runs in demo mode with sample events until you connect Google.

## Spores vs. daily tasks

- **Spores** are your big plans from Google Calendar: work, payday, activities. They live on the mushroom's spots and in **Today's spores**.
- **Daily tasks** are your everyday chores (brush teeth, clean room…). Click **✎ Edit list** to type or paste your list, one task per line.

The desktop icon opens Fungus 365 as a slim window docked on the right side of your screen. The 🌙/☀️ button switches night and day mode.

## Daily tasks + weekly reward

The **Daily tasks** panel is your daily checklist.

- Tap the circle next to a task when you've done it today to earn its points. The mushroom guy jumps and throws spores.
- Finish every task in a day for an **all-done bonus**.
- Points add up toward your **weekly goal**. Reach it and your reward unlocks, then hit **Claim**.
- Points start over every week. The little dots show each day of the week, and you can tap one to fill in a day you forgot.
- **Edit** lets you rename or delete tasks, change their points, and set your reward, weekly goal and bonus.

Your progress is saved to `data\habits.json` in this folder, so it's the same in any browser on this computer.
It only saves while the app is running through `start.bat`.

## Start it

Double-click **`start.bat`**. A window opens with the little server and your browser opens
http://localhost:8080. Keep that window open while you use the app.

(It has to run from `localhost`, because Google sign-in won't work if you just open `index.html` directly.)

## Connect your Google Calendar (one time, ~5 minutes)

Google needs a free "OAuth Client ID" so the app is allowed to ask for your calendar.

1. Go to https://console.cloud.google.com/projectcreate and create a project (any name, like "Fungus 365").
2. Enable the **Google Calendar API**: https://console.cloud.google.com/apis/library/calendar-json.googleapis.com
3. Open **Google Auth Platform** (the OAuth consent screen):
   - App name: Fungus 365, your email as support email
   - Audience: **External**, leave it in **Testing**
   - Add your own Gmail address under **Test users**
4. Go to **Clients → Create client**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `http://localhost:8080`
   - Create, then copy the **Client ID** (ends with `.apps.googleusercontent.com`)
5. Open `config.js` and paste it between the quotes:
   ```js
   GOOGLE_CLIENT_ID: "1234567890-abc.apps.googleusercontent.com",
   ```
6. Reload the page and click **Connect Google**.

Google will warn that the app "hasn't been verified". That's normal for your own personal app in
Testing mode. Click **Continue**.

**Work calendar:** anything that shows in your Google Calendar shows here. If your work calendar is on a
separate work Google account, share it with your personal account (or subscribe to it) in Google Calendar
and it will appear in the Calendars menu.

## Good to know

- Your calendar data goes straight from your browser to Google. Nothing is stored anywhere else.
- Google sign-ins last about an hour. After that you'll see a **Reconnect** button.
- Edits to a repeating event change only that one day.
- Calendars you can only view (like holidays) open read-only, with a link to open them in Google.

## Files

| File | What it is |
|---|---|
| `index.html` | The page and the mushroom drawing |
| `style.css` | All the looks (light and dark mode) |
| `app.js` | Calendar logic, Google sign-in, Google Calendar API |
| `habits.js` | Daily tasks, spore points and weekly reward |
| `data\habits.json` | Your saved daily-task progress (created automatically) |
| `config.js` | Your Google Client ID and week-start setting |
| `serve.ps1` / `start.bat` | Tiny local web server, no installs needed |

# Overdrive Football

A retro pixel-art football management game set in the **Overdrive Football League (OFL)**.

## Run it
Double-click `index.html` to open it in Chrome, Edge or Firefox. Nothing needs to be installed.

If your browser won't keep saves when you open it as a file, run a local server from this folder and go to http://127.0.0.1:8765:

```
python -m http.server 8765 --bind 127.0.0.1
```

## The league
- 32 teams, built like the NFL: two conferences with four divisions of four.

| | East | North | South | West |
|---|---|---|---|---|
| **WFC** | Marshals, Minotaurs, Glaciers, Twisters | Storm, Force, Warriors, Sasquatch | Rebels, Scorpions, Matadors, Meteors | Megalodons, Admirals, Volcanoes, Sabertooths |
| **EFC** | Dragons, Knights, Sentinels, Mammoths | Spartans, Vultures, Rhinos, Timberjacks | Vipers, Royals, Firebirds, Crocodiles | Pharaohs, Griffins, Outlaws, Jackals |

- 10, 12, 14, 16 or 17-game seasons (chosen at the start or under Settings). Every length has six division games and four against another division of the conference. 12 games add two against the other conference, 14 add four, and 16 and 17 also add teams that finished in the same place last year. The opposing divisions rotate every year, and the season ends with a division game. The 16 and 17-game seasons have a bye between weeks 5 and 12.
- Playoffs: four division winners and three wild cards per conference. #1 has a bye. Wild Card, Divisional Round, Conference Championships, then the **Overdrive Bowl**. Ties are broken the NFL's way (`breakTie` in `js/league.js`).
- Trade deadline: halfway through the season. Trades open again before the draft.
- Leagues started with 12 or 16 teams keep their teams, schedule and playoffs.
- After the Overdrive Bowl comes the **Pro Bowl**: a real game between the WFC and EFC All-Stars. You can play it (you coach your conference's team) or sim it. Players wear their conference's uniform with their own team's helmet. Every player on the winning side gets a **Pro Bowl ring**. Pro Bowl stats show in the box score but don't count toward season totals.
- Awards: **MVP, OPOTY, DPOTY, ROTY, OROTY, DROTY**, Bowl MVP, Pro Bowl MVP, **All-Pro 1st and 2nd teams** (full starting lineups) and Pro Bowl selections. Each award has its own icon on player cards. Championship rings (gold) and Pro Bowl rings (silver) are shown separately.
- Trades: swap players and draft picks (the next three drafts) with any team, on the TRADES page. Open except from the trade deadline through the Pro Bowl, or while one of your games is unfinished. The other team's answer depends only on the values in the offer (`evalTrade` in `js/league.js`), shown as a bar; there is no luck in it.
- Trade offers: other teams ask for a player who fills one of their needs, or for your pick during the draft. Offers show on HOME, TRADES and in the draft room, last two weeks, and are always ones the team would accept.
- Computer teams also trade with each other (season, draft and offseason) when both sides see the deal as fair. The TRADES page lists every deal.
- Onside kicks: offered when you kick off while behind in the second half; computer teams try them late. The ball must go 10 yards, and whoever gets to it first and holds on has it.
- Aiming a pass behind the QB makes him tuck the ball and run.
- Offseason: a 4-round draft of college prospects, free agency, player aging and development, retirements and the Hall of Fame. Prospects and free agents can be sorted by overall or potential. Overalls change once a year, when the new season starts: players up to 26 grow, faster the further they are below their potential, and players decline from 30 on.
- Team needs: the roster page's **TEAM NEEDS** tab ranks each position against the league, weakest first. Your three biggest needs also show in the draft, free agency and trades. Trades and offers show how your overall, offense and defense would change.
- Cutting players: press **CUT PLAYERS** on the roster page, or CUT PLAYER on any of your players' cards. If that leaves you short at a position, the best free agent there is signed in his place. You can't cut during an unfinished game.
- Your own players are marked in blue wherever they are listed with players from other teams.

Every player on every team is tracked forever: season and career stats, playoff stats, college background, draft info, rings and awards.

Rosters are laid out like a real lineup. The offense has the five linemen with the QB and RB behind them and receivers out wide; the defense has the line, linebackers, corners and safeties. Players appear as Retro-style cards. Use **Edit Depth Chart** to swap players: click one, then another player at the same position.

**Return man:** under Special Teams, press CHANGE on the RETURN card to name who fields kickoffs and punts. Returns have their own stats, leaderboards, milestones and records.

Players also have a **Stamina** rating. Sprinting drains energy, and tired players slow down and are easier to tackle, so a runner can't just outrun everybody once he's behind the defense. Fatigue carries over between plays and recovers when the offense changes.

## Controls (on the field)
**Offense:** before the snap, choose RUN (`1`) or PASS (`2`). The offensive coordinator picks the play, and its routes or running lane are drawn on the field.

| Action | Control |
|---|---|
| Run / pass | `1` / `2`, or the buttons |
| Audible (pick a formation or play) | `A` or the AUDIBLE button; `←`/`→` change the list, `1`–`9` pick |
| Punt / Field goal | `P` / `K` |
| Snap | Space / Enter, or the SNAP button |
| Throw | Press anywhere and pull **back** like a slingshot, then release. You can switch to "Direct" aiming in Settings. |
| Scramble | Arrow keys / WASD before you throw |
| Steer the ball carrier | ↑/↓ or W/S, or hold the mouse above or below the runner |
| Cut back | ← / A |
| Juke | Space, or a quick tap |
| Kick | Click or press Space when the marker is in the green |
| Timeout | `T`, or the TIMEOUT button, between plays while the clock is running, or before their field goal to ice the kicker |
| Kneel / spike | `N` / `X`, or the buttons, when the situation calls for them |
| Menu (stats, settings, controls, sim the rest) | Esc |

**Defense:** the opponent's play is hidden. Pick **Man**, **Zone** or **Blitz** (`1`/`2`/`3`) and the field shows every job: red arrows rush, orange lines are man coverage, blue areas are zones, yellow is the man you control. Press Space or READY when set. Before the snap, click a defender or press Tab to choose who you control. During the play, move him with the arrow keys/WASD or by holding the mouse, and press Space to switch to the defender nearest the ball. You can hand any drive to the simulator with **SIM DRIVE**, or set Settings → Defense to *Simulate* to skip defense entirely.

**On the field, what you see is what happens:**
- A pass is a real ball in flight. Only a player it actually reaches can catch it, tip it or intercept it. A ball that hits a defender can be picked off, and a tipped or dropped ball stays live until it hits the ground. Most drops and breakups fall incomplete; a ball only pops up when it was almost caught.
- Players have momentum. How quickly they speed up, stop and cut depends on agility and stamina. Tacklers take angles to cut the runner off. Bodies bump instead of passing through each other.
- On offense you choose RUN or PASS, or call an audible to pick the formation and play yourself while the play clock runs. The coordinator calls the play (15+ pass concepts, 8 runs) and its routes show before the snap.
- Plays come from eight formations: Spread, Trips, Bunch, Empty, Pistol, Singleback, I-Form and Heavy. The run and the pass each have their own, so when you switch, the offense shifts into the other one and the defense moves with it.
- Field goals and extra points put full 11-man units on the field. The ball is snapped to the holder, the line holds off the rush, and a rusher who gets a hand on the ball blocks the kick. Waiting too long to kick gives the rush time. The kick is good only if the ball flies over the crossbar between the uprights; it can also hit them.
- The screen stays clear like a TV broadcast. There are no pop-up captions; the score bug at the top shows the down and distance. Jersey numbers and stars show before the snap (Settings can show them during plays too). Hover over a player for his card.
- Defenders next to the receiver stay on their feet and get an arm in as the ball arrives. The closer they are, the better placed the ball must be to be caught. Moving him off his spot before it gets there is pass interference.
- Scramble drill: a receiver finishes his route and keeps going the same way for about a second before he works to get open. Men running across the field (digs, ins, crosses, drags, posts) keep going across it until they near the sideline. They only break off early when the quarterback has clearly left the pocket and their route doesn't lead to his side. Short routes turn and go deep, deep routes come back short, and he keeps moving once he gets there. Receivers stay on the field, even for a pass that is heading out of bounds.
- Kickoffs and punts are played live. The kicking team covers in lanes with two safeties back, so long kickoff returns are rare. When you're receiving, you control the return man once he has the ball (steer with ↑/↓, juke with SPACE). He fair-catches a punt if the coverage is on top of him and takes a knee on a deep kickoff.
- The camera follows the ball across and up and down a deeper field. A pass shows only the ball and its shadow, so you read its flight the way you would on TV. When you pull back to throw, the camera slides downfield the farther you pull.
- Instant replays: touchdowns, interceptions, gains of 25+ yards and kick returns of 40+ are shown again right after the play, slowed down around the catch. The game and play clocks stand still. A replay draws the recorded positions of every man and the ball, so it is the play that really happened. Press **Space** (or tap) to skip and **R** or SAVE REPLAY to keep it. Every highlight can be watched again from the game menu, the box score and the **REPLAYS** page, with pause, slow motion and a slider. Up to 60 can be saved; unsaved ones make room for newer ones (120 kept). Settings can turn the automatic replays off.
- Quarters default to 2 minutes of real clock. Change this in Settings.
- A play is only a safety if the ball carrier is tackled in his own end zone or goes out of bounds there.
- **Esc** or the **MENU** button opens the game menu: the score, every player's stats this game, settings and controls.

## Files
- `js/data.js`: teams, colors, cities (cities are flavor text, so edit them freely), names, colleges
- `js/league.js`: players, seasons, standings, awards, draft, offseason, leaderboards, saving
- `js/sim.js`: play-by-play simulator
- `js/game.js`: the playable field: play calls, routes, offense and defense AI, stamina
- `js/sprites.js`: the pixel art (font, player sprites, portraits, icons)
- `js/ui.js`: menus, lineups, player cards, leaderboards, awards, Pro Bowl

The team picker for a new franchise shows every team's overall. The players are made when the picker opens, so the league starts with exactly those teams.

There are five save slots (**ALL SAVES** on the title screen). A new or imported franchise always goes into an empty slot, so it never replaces another one. **COPY** makes a backup inside the game and **EXPORT** saves one to a file. Saves are stored in the browser's localStorage. A league too big to fit there as plain text is stored compressed. Replays are kept apart from the saves, in the browser's IndexedDB; in the Claude artifact, saved replays also go to your account.

## Phone and web version

Play it at https://mekeladon.github.io/Overdrive/ (GitHub Pages, served from the `main` branch; there is no build step). When a file changes, raise the `?v=` number in `index.html` so browsers fetch the new version.

The same files also run as a claude.ai artifact.

- `js/platform.js` handles saving. In the artifact the league is stored in your own private cloud area, so phone and computer share the same saves (all five slots). Opened as a plain page, it saves in the browser only.
- On a touch screen the field reshapes to fit the phone: upright (buttons under the field) or sideways (full screen). Drag anywhere to steer, pull back to throw, and use the on-screen JUKE / SWITCH / LOB / SCRAMBLE buttons.
- A game in progress is saved after every play (`L.live` in the save, plus the small key `ofl_live_v1` between drives; slots 2-5 add `_2` to `_5` to the key names). Leaving it, or closing the app, brings you back to the same spot; it cannot be started over or simulated from scratch. A play that was still running is run again, except that a finished kick or an interception stands.

## Ends, full screen and catches

- Teams switch ends every quarter: you go right in quarters 1 and 3 and left in 2 and 4, and your opponent goes the other way. Settings → Field direction can keep you going right all game. The scoreboard arrow shows which way the offense is going.
- Full screen: the corner button on a touch screen, the menu, the title screen, or F on a keyboard. Browsers that don't allow it (iPhone browsers, for example) show a message.
- Receivers run through passes that lead them and keep their speed after the catch. They only pull up for a ball that is short, behind them or on a stopping route.

## Clock and penalties

- The game clock runs in real seconds, with no runoffs. After a tackle in bounds it keeps running. Going out of bounds, incomplete passes, scores, changes of possession and penalties stop it until the next snap.
- The play clock is 20 seconds from the end of each play. Let it run out on offense and it is delay of game.
- Quarters default to 2 minutes of real clock (Settings → Quarter length).
- Punts are played live, eleven against eleven. The punter gets the ball about two seconds before the kick is away; a rusher who gets to him tackles him, and one with a hand in the ball's path blocks it. A blocked punt is a live ball the return team can run back. When they punt, click a rusher (or SPACE to switch) and steer him.
- The clock runs from the kick on kickoffs, punts and field goals, and keeps running into the next drive. Only scores, going out of bounds, penalties, injuries and timeouts stop it.
- Overtime is sudden death: the next score wins. It is 10:00 long whatever the quarter length (`OT` in `js/sim.js`), so a regular season game rarely ends in a tie (about one per league season). Playoff games keep going until somebody scores.
- Timeouts: three per team each half (two in overtime), shown as marks under the team name. A timeout stops the clock until the next snap. Called just before the other team's field goal (even with the clock stopped), it ices the kicker: he has to reset and is more likely to miss, above all from long range. The other coach does it to you on late kicks that tie the game or take the lead; your marker then moves faster and the green zone is smaller. The other team uses its own when it is behind late or driving at the end of a half.
- Players walk back to the line between plays. Kickoffs, safeties and quarter breaks use a short fade.
- The offense can snap the ball as soon as it is set, ready or not on the other side. Defenders who are still getting lined up play from where they are, and one on the wrong side of the ball is offside (5 yards, and the play goes on). Computer teams do this too when they hurry with the clock running.
- Penalties: false start, encroachment, offside, delay of game, holding, illegal contact, pass interference, face mask, roughing the passer, block in the back. The team that was fouled accepts or declines (keys 1 and 2).

## What you see is what you get

Nothing on the field is decided by a hidden roll. Ratings change what players can do, and chance only affects what they try (an aim, a route to the ball, a grab), which you then see.

- Tackles: square contact brings the runner down, a glancing hit slides off. A juke makes him a smaller target.
- Blocks: a blocker has to be in front of a defender, between him and where he is going. Once the defender is past him, or you steer your man away from him, the block is over.
- Sacks: a passer in the pocket holds the ball loosely, so a hard, square hit knocks it out (about one sack in six). Once he scrambles he protects it like any runner.
- Computer quarterbacks move away from the rush, and tuck the ball and run when nobody is open or the rush is on them and there is a lane. Quicker ones do it more.
- Roughing the passer: only when a defender keeps driving into him half a second or more after the throw. Let go of the controls and your man pulls up; a bump is not a foul.
- Catches: decided by where the ball meets the hands. A receiver with nobody near him rarely drops a ball that hits him. With a defender in reach, the closer he is and the better he covers, the more likely he knocks it out. Off the fingertips it usually falls incomplete.
- Jumping: with a defender on him, a receiver goes up and takes a floating pass at the top of his jump instead of waiting for it to come down. He also jumps for lobs he is standing under and for balls that would sail over his head. The defender next to him goes up too. How high depends on agility and height, and he has to land in bounds. An open receiver on the move still catches it in stride.
- Defenders never dive at a pass, and a missed tackle never puts them on the ground. Only the man who makes the tackle goes down, together with the runner. A defender who misses is carried past by his own speed and has to turn and chase; on a receiver he gets a hand in, slows him down and tries again.
- Injuries: only from very hard hits, sooner if a man is tired. He goes down with a red cross over him, limps off and his backup comes in. He can miss a few plays, the game, or weeks (`slam` and `hurt` in `js/game.js`; `p.inj` in the save). Simulated games have them too. Settings can turn them off.
- Fumbles: only on violent hits. The ball is live and whoever reaches it first has it.
- Kicks: good when the ball passes between the posts and over the bar. The green zone is the width of the posts. The rush keeps coming: wait too long (about 2 to 3 seconds) and it reaches the holder and blocks the kick.
- Fouls: each one is a visible act and is flagged every time (rules are listed above `PEN` in `js/game.js`).
- At the end of every play a short call says what happened (GAIN OF 12, SACK, TOUCHDOWN), with a second line for a first down, turnover or return.

## Stat cards, milestones and records (`js/feats.js`)

- After a play counts (once any flag is settled), cards show each player whose stats changed: what he just did and his line for the game. The next snap clears them.
- Milestones: per game, season and career (the lists are at the top of the file).
- Records: single game and longest play (kept in the save as `gr`, playoffs included), most in a season (from the second season) and career (from the third). The Pro Bowl does not count.

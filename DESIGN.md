# Basketball Career Sim — Design v0.1

## Pillars
- Web-based, mobile-first (installable PWA), single-player, deep management.
- Games fully simulated; player drives decisions, not plays.
- Simple, clean visuals: flat UI, team colors, stat bars, charts. No generated art.

## Tech
- Vite + React + TypeScript, PWA (installable, offline).
- Mobile-first layout (portrait, bottom nav), works on desktop.
- State: Zustand. Saves: IndexedDB (Dexie), multiple slots, autosave weekly, export/import file.
- Sim engine: pure TS module, seeded RNG, unit-tested, UI-independent.

## Career Path
High school → college → draft → pro → retirement → legacy/HOF.

| Level | Teams | Games | Playoffs | Opponent strength |
|---|---|---|---|---|
| High school (4 yrs) | regional league | ~25 | state tourney, single elim | low |
| College (1–4 yrs) | conferences | ~32 | conf. tourney + 64-team single elim | mid |
| Pro | 30 | 82 | 16 teams, best-of-7 | high |

All names fictional (generated teams, cities, players).

## Systems
1. **Player**: ~15 attributes (shooting, finishing, playmaking, defense, rebounding, athleticism, IQ), position, archetype, potential, age curve.
2. **Weekly loop**: set training focus + rest, manage energy/injury risk, sim games, handle events.
3. **Game sim**: possession-based engine → box scores, team results, minutes driven by coach trust + ratings.
4. **Progression**: XP from training/games, potential cap, aging decline, injuries.
5. **Relationships**: coach, teammates, agent, family. Affect minutes, chemistry, trades.
6. **Money**: contracts, endorsements, spending (trainers, housing, investments).
7. **Fame/Media**: interviews (choice-based), social following, reputation.
8. **Contracts**: negotiation, free agency, trade requests, team fit.
9. **League**: full AI rosters, standings, playoffs, draft, awards, stat leaders.
10. **Legacy**: career stats, records, rings, awards, HOF score.

## Screens
Home (week hub) · Player · Training · Schedule/Results · Box Score · League · Finances · Relationships · Inbox/Events · Career/Legacy · Save Slots.

## MVP Scope
Full path HS → college → pro, all three leagues, weekly loop, sim engine, progression, contracts, saves. Add media, endorsements, overseas after.

## Open Questions
- None blocking. Free, no monetization.

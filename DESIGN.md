# Basketball Career Sim — Design v0.1

## Pillars
- Mobile, single-player, deep management.
- Games fully simulated; player drives decisions, not plays.
- Simple, clean visuals: flat UI, team colors, stat bars, charts. No generated art.

## Tech
- Expo (React Native) + TypeScript.
- State: Zustand. Saves: SQLite (expo-sqlite), multiple slots, autosave weekly.
- Sim engine: pure TS module, seeded RNG, unit-tested, UI-independent.

## Career Path
High school → college / overseas → draft → pro → retirement → legacy/HOF.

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
Pro career only (draft → retirement), one league, weekly loop, sim engine, progression, contracts, saves. Add HS/college, media, endorsements after.

## Open Questions
- Fictional league/teams? (required — no real names/branding)
- Season length / league size?
- Monetization (none / one-time / ads)?

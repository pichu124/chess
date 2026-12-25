# Poker with friends

**Why.** The owner asked for poker "only for people to play each other, no machine". Approved in chat: a free table (join and leave at any time) rather than a knock-out tournament. For fun among friends: chips are points, never money, and nothing can be bought or cashed in.

## What people get
- No-limit Texas Hold'em, 2 to 8 people, one invite link. 1,000 chips and blinds 5/10 unless the person opening the table picks otherwise; 30 seconds a turn.
- Fold, check, call, bet or raise (slider, half pot, pot, all in). Out of time: check if free, else fold; twice in a row sits the person out until they come back.
- Join, sit out and leave whenever; broke players take another starting stack. A new hand is dealt by itself.
- At the end: cards shown, who won what and with which hand; side pots split correctly. A list of who is up and down this session, and the last hands.
- Ready-made phrases, a link for watching (watchers never see hole cards), a page with the ranking of hands. Menu: Bạn bè, Hướng dẫn, Hồ sơ.

## Approaches
1. **Rules inside the database** (chosen). Cards are secret, so something no player controls must shuffle, deal, check bets and pick the winner. The app already runs its rooms as Postgres functions; no new service.
2. An edge function in TypeScript: nicer language, but a second thing to deploy, and it still needs the same locking in the database.
3. Browsers deal to each other: no server work, but anyone could read the others' cards.

## Decisions *(calls)*
- A seat gets only its own two cards; the deck and other hands never leave the database until a showdown. The shuffle uses the strong random source, not `random()`.
- Every hand still in at the showdown is shown. A hand won because all others folded is not.
- No clock runs on the server: whoever has the page open reports that time is up, and the server checks it.
- A raise smaller than a full one (all in) lets the others call but not raise again, unless such raises add up to a full one.
- Odd chips go to the first winner left of the dealer. An uncalled bet goes back.
- The dealer button moves to the next person dealt in; missed blinds are not collected later.
- Opening a table leads straight to it: everybody, the opener too, taps an empty seat to sit down. Seats can be changed until the first hand; a name is asked for only if there is none yet.
- A poker room code has nine characters and starts with 5.

## Must hold (each has a test)
- Chips are neither made nor lost, over thousands of random hands. The same hands scored by a second, independent program give the same winners and shares.
- No answer from the server ever holds a card its reader may not see.
- A repeated or late request never plays twice. Two people out of time, leaving mid-hand, leaving when all in, one person left: the table always goes on.
- 320 px phones, dark mode, slow networks.

## Plan
- [x] Database: seats, dealing, betting, pots, clock; tests with fixed cards and random play
- [x] Shared page parts: poker as a game in the menu without machine, puzzles or analysis
- [x] Hand names and ranking, table, actions, end of hand
- [x] Open a table, join, watch, phrases, standings, profile, guide
- [x] Browser scenarios, phone screenshots, README, independent review
- [x] Choosing one's seat at the table instead of a waiting page (`20261226120000_poker_seats.sql`)

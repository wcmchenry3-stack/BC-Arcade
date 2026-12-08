# Scripts for the December 2026 computer-player review

One-off analysis scripts behind [CPU-PLAY-REVIEW-2026-12.md](../CPU-PLAY-REVIEW-2026-12.md). They are not part of the app or CI. Run them from the repo root after `npm ci` in `frontend/`:

```sh
CPU_REVIEW_DATA=/path/to/exports npx --prefix frontend tsx docs/research/cpu-review-2026-12/<script>.ts [args]
```

`CPU_REVIEW_DATA` is the folder holding the exported games (below). Results are written there too.

| Script               | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yacht_regret.ts`    | Replays `yacht_games.txt` through the engine and scores every computer hold and category choice against the oracle (λ = 1). It also scores your category choices. Prints observed vs Hard-softmax-expected EV-loss.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `yacht_winchance.ts` | Win-chance study. `live`: the computer's decisions in the exported games; `sim N`: N fresh Hard-vs-Hard games. Env: `N` rollouts per option (default 400), `FROM` first round for categories (9), `HOLD_FROM` first round for holds (11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `yacht_simstats.ts`  | Simulated Hard mean, upper-bonus and Yacht rates (`tooling/yacht` harness).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `hearts_analysis.ts` | Rebuilds every hand in `hearts_events.txt` and re-runs the Conservative CPU on each decision (determinism check). Then it dissects each hand: the pass the human received, when the moon threat triggered, missed stops, hearts fed onto the human's tricks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `hearts_moonsim.ts`  | `moonShooterPolicy` vs 3 × Conservative and vs the legacy table (`node … 300`); pass `conservative` as the second argument to put a Conservative in seat 0 instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `hearts_fixsim.ts`   | The fix prototypes. It needs temporary edits to `conservative/terms.ts` (`MOON_THRESHOLD` from `HEARTS_MOON_T`), `conservative/pass.ts` (with `HEARTS_KEEP_STOPPER`, drop the top HIGH heart from the pass list when it is A/K) and `conservative/play.ts` (with `HEARTS_NOFEED`, in `discard`, under a moon threat with X winning or able to overtake, keep only non-point candidates when any exist). These edits were reverted after the run and are not shipped.                                                                                                                                                                                                                                                                                                  |
| `hearts_mixsim.ts`   | Mixes the Conservative and legacy (Cautious) pass and play against the moon bot and a Schemer proxy. Run it on the shipped code, then with the prototype edits and `HEARTS_MOON_T=1 HEARTS_BOLD=3 HEARTS_ACTIVE=2 HEARTS_ACTIVE_LEAD=1`. The edits: `terms.ts` adds `tricksWon` to the view, and with `HEARTS_BOLD=k` `moonThreat` also names an opponent who won every trick so far (at least k) before any points. `play.ts` adds these rules while there is a threat: `moonTake` wins with the highest beating card when the threat leads or plays after (`HEARTS_ACTIVE=2`: pointed or not); no Q♠ under the threat's A♠/K♠; `discard` drops hearts and Q♠; `lead` leads the top heart, or the card fewest out cards beat. The edits were reverted after the run. |

## Exporting the games (dev Supabase branch, read-only)

Yacht, one line per game: `n|outcome|turns`, a turn `<seat><round>:<rolls>><category index>[!<ro>]`. The computer's turns (seat 1) keep every roll as `ddddd[.mask]`; the human's keep only the final dice.

```sql
with gs as (
 select g.id, g.outcome, row_number() over (order by g.started_at) rn
 from games g join game_types gt on gt.id=g.game_type_id and gt.name='yacht'
 where exists (select 1 from game_events e join event_types et on et.id=e.event_type_id
               where e.game_id=g.id and et.name='turn_completed')),
tt as (
 select gs.rn, e.event_index, (e.data->'actor'->>'seat') seat, e.data->'rolls' rolls,
  (e.data->'actor'->>'seat') || (e.data->>'r') || ':' tag,
  '>' || (e.data->'s'->>0) || coalesce('!'||(e.data->>'ro'),'') sfx
 from gs join game_events e on e.game_id=gs.id
 join event_types et on et.id=e.event_type_id and et.name='turn_completed'),
t2 as (select rn, event_index, tag ||
  case when seat='1' then (select string_agg((select string_agg(d::text,'' order by o)
         from jsonb_array_elements_text(ro->0) with ordinality a(d,o)) || coalesce('.'||(ro->>1),''), ',' order by ri)
       from jsonb_array_elements(rolls) with ordinality b(ro,ri))
  else (select string_agg(d::text,'' order by o) from jsonb_array_elements_text(rolls->-1->0) with ordinality a(d,o)) end
  || sfx tok from tt)
select string_agg(line, E'\n' order by rn) from (
 select rn, rn::text || '|' || (select outcome from gs g2 where g2.rn=t2.rn) || '|' ||
        string_agg(tok,';' order by event_index) line from t2 group by rn) z
where rn between 1 and 65;
```

Hearts, one line per event: `game|event_index|name|data` (the recorder envelope removed).

```sql
with gs as (select g.id, row_number() over (order by g.started_at) gn
 from games g join game_types gt on gt.id=g.game_type_id and gt.name='hearts'
 where exists (select 1 from game_events e join event_types et on et.id=e.event_type_id
               where e.game_id=g.id and et.name in ('hand_played','hand_opened')))
select string_agg(gs.gn || '|' || e.event_index || '|' || et.name || '|' || (e.data - 'v' - 'unit' - 't_ms')::text,
                  E'\n' order by gs.gn, e.event_index)
from gs join game_events e on e.game_id=gs.id join event_types et on et.id=e.event_type_id
where et.name in ('hand_opened','hand_played','game_started');
```

The computer's category regret over all games needs no export: it is in each computer turn's recorded `ev` (`[chosen, best]`):

```sql
select count(*), avg((e.data->'ev'->>1)::float - (e.data->'ev'->>0)::float)
from game_events e join event_types et on et.id=e.event_type_id and et.name='turn_completed'
where e.data->'actor'->>'kind'='cpu';
```
